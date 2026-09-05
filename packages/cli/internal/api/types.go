package api

// ManifestEntry mirrors the TS ManifestEntry (AGENT.md §5.1). JSON tags match
// the on-the-wire shape produced by the Lambda.
type ManifestEntry struct {
	ID         string   `json:"id"`
	Key        string   `json:"key"`
	Hash       string   `json:"hash"`
	Size       int      `json:"size"`
	CreatedAt  string   `json:"createdAt"`
	ModifiedAt string   `json:"modifiedAt"`
	Title      string   `json:"title"`
	Folder     string   `json:"folder"`
	Tags       []string `json:"tags"`
}

// CaptureResult is the body returned by POST /notes: the new manifest entry plus
// the note body (§6).
type CaptureResult struct {
	Entry ManifestEntry `json:"entry"`
	Body  string        `json:"body"`
}

// HealthResponse is the body of GET /health.
type HealthResponse struct {
	OK      bool   `json:"ok"`
	Service string `json:"service"`
	Version int    `json:"version"`
}
