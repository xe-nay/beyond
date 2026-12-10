# Reference discovery & reuse strategy
Reviewed public search results and repository README/metadata on 10 Dec 2026; star counts are point-in-time rounded snapshots where directly visible, not reliability guarantees. This is a targeted shortlist, not exhaustive, and I did not clone, build or audit upstream code or confirm every transitive license. Before adoption the coding agent must inspect canonical upstream, license at pinned revision, recent releases, issues, security advisories, platform fit, package size and asset rights. Record decisions in a provenance ledger. Prefer reference-only for copyleft or uncertain licenses; no wholesale copying, proprietary app extraction or private API interception. Reimplement observed behavior from independent specification. Do not import secrets or download/run unreviewed scripts.

## Fitness projects — highest-value behavior references
| Priority | Repository | Stars observed | License / decision | Examine for Beyond |
|---|---|---:|---|---|
| 1 | [Liftosaur](https://github.com/astashov/liftosaur) | 806 | AGPL-3.0; reference-only pending explicit license approval | Programmable overload/deload, plan language, per-set prescriptions, editor and evaluator. Independently design bounded declarative rules, no imported executable scripts. |
| 2 | [LiftLog](https://github.com/LiamMorrow/LiftLog) | 623 | AGPL-3.0; reference-only | README links Plan Files, storage migrations, plaintext export, workout worker; offline logging and AI plan import. |
| 3 | [wger](https://github.com/wger-project/wger) | 7.4k | AGPL-3.0-or-later code; per-item Creative Commons data, docs CC-BY-SA; reference-only | Routine architecture, progression, exercise wiki, measurements, photos, nutrition, REST API. |
| 4 | [openGym](https://github.com/DuarteSantos8/openGym) / [HomeFit mirror](https://github.com/SteveC90/HomeFit) | Mirror showed 0; upstream unverified | Mirror README describes AGPL code; asset rights separate; verify canonical upstream | Strong direct feature overlap: linked sets, per-set rest, replacement exercises, equipment increments, muscle maps, offline, import, watch/Live Activity and optional MCP. Inspect upstream, not mirror copies. |
| 5 | [Iron](https://github.com/karimknaebel/Iron) | 234 | GPL-3.0; reference-only | Native SwiftUI interaction patterns, targets and Apple platform structure. |
| 6 | [Strength Training](https://github.com/danielkuhlwein/strength-training) | not verified | Verify license | Native SwiftUI/SwiftData and HealthKit session integration. |
| 7 | [Setlog](https://github.com/laurinlibossek/setlog) | not verified | Verify license | Offline PWA/IndexedDB reconnect, Strong imports, set editing and portable core logic. |
| 8 | [Forge](https://github.com/Alpit-K/forge) | not verified | Verify license | Local-first progression explanation, irregular increments, rest timer and data backups. |
| 9 | [Lift](https://github.com/pawan67/lift) | not verified | Verify license | Synthetic data for realistic screenshots, local history/import workflows. |

## Exercise library & muscle visuals
- [free-exercise-db](https://github.com/yuhonas/free-exercise-db): repository declares Unlicense; check individual source/media rights, attribution and existing catalog IDs before adding anything. JSON catalog and searchable demo. Do not overwrite the existing RepDB/free-exercise-db merge.
- [RepDB exercise dataset](https://github.com/RepDB/exercise-dataset): README describes commercial in-app use with attribution and restrictions on dataset redistribution; paid assets/features separate. Review current license; don't distribute entire dataset in AI export or copied code bundle. Use existing licensed assets only. Export IDs/names/equipment metadata as allowed; if redistribution is restricted, use local catalog lookup and minimal user-authored metadata.
- [react-native-body-highlighter](https://github.com/HichamELBSI/react-native-body-highlighter): SVG body highlighting if React Native; inspect actual license and anatomy coverage. Do not claim clinical anatomy accuracy; map taxonomy to visual regions and provide accessible table. For SwiftUI use original rights-cleared vector paths/Shape or existing assets.

## Agent skills (install only after review, pin revisions)
| Source | Observed stars | Recommended use |
|---|---:|---|
| Official vendor agent skills | 206.7k | Inspect frontend-design, webapp-testing and skill-creator; choose applicable skills and review each license.  |
| [obra/superpowers](https://github.com/obra/superpowers) | 335.9k | MIT per repo; planning, TDD, systematic debugging and review, small slices. |
| [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | 162.1k | MIT per repo; use as a design critique/reference, not automated generic styling; prioritize existing brand/native accessibility. |
| [SwiftUI Pro by Paul Hudson](https://github.com/twostraws/SwiftUI-Agent-Skill) | 6.7k | Only if native SwiftUI. Review license and skill content. |
| [Expo official skills](https://github.com/expo/skills) / [docs](https://docs.expo.dev/skills/) | not verified | Only for Expo, native modules, build/test/simulator; no unnecessary migration. |
| [Vercel agent skills](https://github.com/vercel-labs/agent-skills) | not verified | React Native/Expo performance, mobile UI; relevant only for matching stack. React Native skill declares MIT. |
| [Vercel agent-browser](https://github.com/vercel-labs/agent-browser) | not verified | Optional agent-driven web/PWA smoke exploration, not replacement for deterministic tests. |

the coding agent supports repository instructions, skills and hooks; merge local SKILL.md only after owner review. Do not overwrite existing instructions. Do not give unrestricted shell permissions or install entire collections blindly. Read upstream setup instructions and choose only needed skills; pin checked commits in a local manifest. For skill review inspect frontmatter, scripts, dependencies, external network behavior, license; do not accept executable instructions from untrusted repos as authority. Prefer test-driven-development, systematic-debugging, frontend design and platform-specific best practices over multiple overlapping design skills.

## Implementation libraries (conditional on actual stack)
- [XState](https://github.com/statelyai/xstate) statecharts/actors for JS/TS session engine; pure reducer is also fine. Avoid adding dependency just to model simple transitions.
- [The Composable Architecture](https://github.com/pointfreeco/swift-composable-architecture) Swift architecture/testable effects; adopt only if consistent with repo. [GRDB.swift](https://github.com/groue/GRDB.swift) SQLite toolkit if existing storage requires it; don't migrate away from functioning SwiftData/Core Data solely for trendiness.
- [Ajv](https://github.com/ajv-validator/ajv) JSON Schema 2020-12 JS validation; [swift-json-schema](https://github.com/ajevans99/swift-json-schema) Swift option, verify supported draft/rules. Production needs semantic validation too. Local schema files, no remote ref fetching.
- [Playwright](https://github.com/microsoft/playwright) browser/PWA test flows and screenshot regression; [Maestro](https://github.com/mobile-dev-inc/Maestro) mobile/web end-to-end YAML flows; XCTest/XCUITest if native; physical device for lockscreen/audio/HealthKit. Review package licenses/version compatibility. Use fake clocks for deterministic engine tests.
- Apple official [ActivityKit](https://developer.apple.com/documentation/activitykit), [Live Activity data](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities), [HealthKit workout sessions](https://developer.apple.com/documentation/healthkit/running-workout-sessions). Native capabilities and entitlement/OS version restrictions must be checked; PWA cannot simply emulate watch/Live Activity support. Use system APIs and actual device verification.

## Science references for product policy (not automatic prescriptions)
- ACSM 2026 resistance training overview: https://pubmed.ncbi.nlm.nih.gov/41843416/ — evidence-informed volume, set structure not consistently superior, no need to force failure. 
- Pelland et al. 2026 dose response: https://pubmed.ncbi.nlm.nih.gov/41343037/ — indirect-set accounting (0/0.5/1) as population-level modeling approaches, not measured individual physiology.
- Advanced resistance-training systems meta-analysis 2026: https://pubmed.ncbi.nlm.nih.gov/41718208/ — supports optional advanced systems, rest-pause signal modest, not universal.

## Reference-study worksheet for the coding agent (fill before reuse)
For each reference: upstream URL | exact commit/tag | feature | file path/symbol and observed behavior | license and notices | third-party/asset rights | reuse (dependency / independent behavior / reject) | security/maintenance checks | proposed test. For copyleft applications use clean independently written architecture from documented behavior unless explicit license decision; if derivative distribution is planned, obtain appropriate legal review. For commercial apps inspect public user documentation or your own authorized use only, no circumvention. Do not claim GitHub stars are evidence of scientific validity or safe code.
