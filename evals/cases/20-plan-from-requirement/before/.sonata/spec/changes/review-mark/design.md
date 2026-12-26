# Design

Store `marked_at` and `marked_by` on the record row; the export renders the flag from
`marked_at`. Rejected alternative: a separate review table (one more join for a boolean
the row itself owns).
