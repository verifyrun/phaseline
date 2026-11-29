# Find which edition governs a request

The review package exports `discoverGoverningEdition`. Stable 0.4.1 and public RC54 predate this function. Call it before checking outcomes when the user supplies a request without an edition. The application authenticates the receiver, opens its effective release records and pays for the read. The library follows references from the receiver's current root. An unrelated newer record in the same snapshot has no authority over this request.

```js
import {discoverGoverningEdition} from "@verifyrun/phaseline";

const result = discoverGoverningEdition(request, {
  source: "deployments",
  version: "format-1",
  budget: 2,
  cost: 1,
  maxEntries: 256,
  read(bound) {
    // Get this receiver's active root and records at the requested release.
    const {root, nodes} = deployments.snapshot(bound);
    return {source:"deployments", version:"format-1", target:bound,
            status:"complete", root, nodes};
  }
});
if (result.status === "resolved") {
  const remaining = 2 - result.spent;
  // Use the exact target including ruleEdition in the next read and at delivery.
  checkProductPolicy(result.target, remaining);
}
```

An input request has six nonempty string fields: run, release, subject, actor, request and input. Each record is either `{id, links:[...]}` or `{id, edition:"..."}`. IDs are unique within the snapshot. A complete snapshot has all records reachable from its root. The host can omit unrelated records. `maxEntries` counts supplied nodes and links. The result includes actual logical read spend. Physical operations and bytes inside an adapter must be accounted at the application's boundary.

A single distinct reachable edition returns `status:"resolved"` and `target.ruleEdition`. Multiple paths to the same edition are allowed. An empty authoritative selection returns `status:"ask",reason:"missing_authority",editions:[]`. Competing reachable editions return `status:"ask",reason:"conflicting_authority"` and sorted choices. Missing children, foreign evidence, cycles, invalid records or depleted bounds return `status:"hold"` with a reason. The application must acquire a current grant at the actual effect boundary.

The host controls the authoritative root, completeness claim and origin binding. A falsely attested root can select the wrong edition. A missing reachable record cannot establish a competing edition is absent. Compare the direct native query for your storage system with the costs of exposing the same semantics through this interface.

## Enforce the decision at the receiving database

`createGovernedReceiver(db,host)` creates a submission function. The receiving application owns the SQLite connection, reads and authorization. Give ordinary clients the submission endpoint only. Authenticate the six request fields at the transport boundary; an actor name supplied by the client is insufficient. A client can submit the same request after losing its receipt.

```js
import {createGovernedReceiver} from "@verifyrun/phaseline";

const submit = createGovernedReceiver(db, {
  source: "deployments", version: "format-1", maxEntries: 256, maxBytes: 65536,
  read: readMountedAuthority, policy: readPolicy, grant: readCurrentGrant,
  render: renderDeliveredBytes
});
const receipt = submit(authenticatedRequest, 5);
```

Every callback receives the **same open database transaction**. Supply synchronous read-only callbacks and deterministic local rendering. The authority reader returns the source- and request-bound snapshot above. Policy and grant each return `{target, root, allowed}` from the actual record (or null). Their target includes the governing edition; their root is the authority snapshot under which the record applies. An approved policy alone cannot cause a delivery. A grant with an old root, foreign request, wrong actor or withdrawn permission holds the operation. The reference receiver writes the rendered bytes, binding and digest into its own SQLite table. A process crash rolls back uncommitted writes; an exact retry recovers a previously committed digest. The callback interface does not provide atomic delivery to an outside service.

The five logical debits for a new successful submission are receipt lookup, authority read, policy read, grant read and rendering/persistence. An exact retry needs one. `applied` and `recorded` refer to the bytes in this database. An incompatible reuse of a run ID returns a hold. Physical database work, host authentication, callback truth and schema migration remain application responsibilities. [Executable SQLite receiver and native comparison](../studies/governing-edition/maintainer/service.mjs)

### Run the complete example from a clean install of the review package

Run `node node_modules/@verifyrun/phaseline/examples/governed-inbox/demo.mjs` in the consuming project on Node 22.13 or newer. It creates a temporary SQLite database, rejects an outdated grant, delivers one file and reads its receipt after a restart. The installed `inbox.mjs` is the same application adapter used in the fresh maintainer replay. It assumes one authenticated request and its permission and policy tables per database. For a shared database those reads must be scoped to the authenticated tenant and request.

In the inbox starter the authenticated operator owns one transfer row. It binds the exact request, active source slot, root, and SHA-256 of the source record bytes. The server selects that slot on every new request inside the write transaction. Draft slot selections and a previous maintainer's config carry no authority. An absent transfer, mismatched root, altered snapshot or snapshot over the starter's 1 MiB limit holds the request. The database owner must protect the transfer table and bind the actor to an authenticated session. The example checks a local operator record. Verifying a remote operator's signature requires an authenticated integration. Resolving a request also costs a lookup and hashing the mounted data inside the logical source read.
