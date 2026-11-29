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
