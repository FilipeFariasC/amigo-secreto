# Inspiration

Reference material for future brand and style-tile exploration. Nothing here is
an approved brand asset.

## Workflow

1. Drop image files into this directory (they are git-ignored by default).
2. Add one entry per file to `index.json` with source, author, license, and what
   it inspires.
3. Never copy an inspiration asset into `assets/` without an owner decision,
   provenance, license, and checksum.
4. Remove entries and files that are no longer used.

## Entry fields

| Field        | Requirement                                                                |
| ------------ | -------------------------------------------------------------------------- |
| `file`       | File name in this directory, or a URL when the image is not stored locally |
| `title`      | Short human label                                                          |
| `source`     | Where it came from (URL or publication)                                    |
| `author`     | Creator or owner                                                           |
| `license`    | License or usage terms                                                     |
| `permission` | Why we may use it as reference                                             |
| `addedAt`    | ISO date                                                                   |
| `inspires`   | What it should inform (color, type, layout, voice, imagery)                |

Only the manifest is committed by default; images stay local unless their
license permits redistribution and the owner explicitly asks to commit them.
