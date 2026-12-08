/* Entry point for the security regression suite. Imports every *.test.ts so
 * node:test picks them up under a single tsx process (tsx is already a
 * devDependency; no new test framework is introduced). */
import "./authentication.test";
import "./authorization.test";
