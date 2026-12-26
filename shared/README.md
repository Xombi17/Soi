# shared

One subfolder per owner, so two people never edit the same file. Interfaces are defined in section 3 of `docs/SPEC.md`.

| Folder | Owner | Holds |
| --- | --- | --- |
| `qr/` | Shreysh | EMVCo parser |
| `api/` | Varad | Request and response types |
| `contracts/` | Piyush | ABIs, `addresses.json`, EIP-712 types |

Keep secrets out of this folder.
