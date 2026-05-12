import { formatReleaseReadiness, runReleaseReadiness } from "../src/release/release-readiness.js";
const result = runReleaseReadiness();
console.log(formatReleaseReadiness(result));
if (!result.ok)
    process.exit(1);
