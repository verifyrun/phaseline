// Compiles only if the published types describe the library entry.
import {decide, serve} from "@verifyrun/phaseline";
const result = decide("fact a from s.f owner o\nguarantee g when a\n", {subject: "x", at: 1, asOf: 2, records: []});
const status: string = result.g.status;
void status;
const certified = decide("fact a from s.f owner o\nguarantee g when a\n", {subject: "x", at: 1, asOf: 2, records: []}, {witness: true});
const why: string | undefined = certified.g.needs?.[0].setAside?.[0].why;
const side: boolean | number | undefined = certified.g.witness?.release.a;
void why; void side;
serve(0).then(server => { server.address(); server.close(); });
