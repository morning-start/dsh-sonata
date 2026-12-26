# Review mark — change

- Why: the review list cannot tell which records were already reviewed.
- What changes for the user: a reviewer marks a batch; the export shows the flag.

```markdown
## ADDED Requirements

### Requirement: Review flag
The system SHALL expose whether a record has been marked reviewed.

#### Scenario: marked record exports as reviewed
- **WHEN** a reviewer marks a record
- **THEN** the export shows reviewed as true
```
