// Package api is the CLI's HTTP client for the second-brain Lambda (AGENT.md §6).
// Clients never touch S3 directly; every request carries the x-api-key header.
package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Client talks to the REST API Gateway fronting the Lambda.
type Client struct {
	baseURL string
	apiKey  string
	http    *http.Client
}

// New returns a Client. baseURL may include a trailing slash; it is trimmed.
func New(baseURL, apiKey string) *Client {
	return &Client{
		baseURL: strings.TrimRight(baseURL, "/"),
		apiKey:  apiKey,
		http:    &http.Client{Timeout: 30 * time.Second},
	}
}

// APIError is a non-2xx response from the server.
type APIError struct {
	Status int
	Body   string
}

func (e *APIError) Error() string {
	msg := strings.TrimSpace(e.Body)
	if msg == "" {
		return fmt.Sprintf("API returned HTTP %d", e.Status)
	}
	return fmt.Sprintf("API returned HTTP %d: %s", e.Status, msg)
}

// Unauthorized reports whether err is a 401 from the API.
func Unauthorized(err error) bool {
	var apiErr *APIError
	return errors.As(err, &apiErr) && apiErr.Status == http.StatusUnauthorized
}

// do issues a request with auth headers and returns the raw response bytes on 2xx,
// or an *APIError otherwise.
func (c *Client) do(ctx context.Context, method, path string, body any) ([]byte, error) {
	var reader io.Reader
	if body != nil {
		buf, err := json.Marshal(body)
		if err != nil {
			return nil, fmt.Errorf("encoding request: %w", err)
		}
		reader = bytes.NewReader(buf)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("x-api-key", c.apiKey)
	if body != nil {
		req.Header.Set("content-type", "application/json")
	}

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("request failed: %w", err)
	}
	defer resp.Body.Close()

	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("reading response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, &APIError{Status: resp.StatusCode, Body: string(data)}
	}
	return data, nil
}

// Health calls GET /health, verifying connectivity and auth.
func (c *Client) Health(ctx context.Context) (HealthResponse, error) {
	data, err := c.do(ctx, http.MethodGet, "/health", nil)
	if err != nil {
		return HealthResponse{}, err
	}
	var out HealthResponse
	if err := json.Unmarshal(data, &out); err != nil {
		return HealthResponse{}, fmt.Errorf("decoding health response: %w", err)
	}
	return out, nil
}

// Capture calls POST /notes with a raw thought and returns the filed note.
func (c *Client) Capture(ctx context.Context, text string) (CaptureResult, error) {
	data, err := c.do(ctx, http.MethodPost, "/notes", map[string]string{"text": text})
	if err != nil {
		return CaptureResult{}, err
	}
	var out CaptureResult
	if err := json.Unmarshal(data, &out); err != nil {
		return CaptureResult{}, fmt.Errorf("decoding capture response: %w", err)
	}
	return out, nil
}
