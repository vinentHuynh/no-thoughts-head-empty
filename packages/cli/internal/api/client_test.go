package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

// newTestServer returns a server that enforces the x-api-key header, mimicking
// the Lambda router's auth behaviour.
func newTestServer(t *testing.T, key string, handler http.HandlerFunc) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("x-api-key") != key {
			w.WriteHeader(http.StatusUnauthorized)
			w.Write([]byte(`{"error":"Unauthorized"}`))
			return
		}
		handler(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestHealthOK(t *testing.T) {
	srv := newTestServer(t, "k", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/health" {
			t.Errorf("unexpected path %q", r.URL.Path)
		}
		w.Write([]byte(`{"ok":true,"service":"second-brain","version":1}`))
	})

	c := New(srv.URL, "k")
	got, err := c.Health(context.Background())
	if err != nil {
		t.Fatalf("Health: %v", err)
	}
	if !got.OK || got.Service != "second-brain" || got.Version != 1 {
		t.Errorf("unexpected health: %+v", got)
	}
}

func TestHealthUnauthorized(t *testing.T) {
	srv := newTestServer(t, "right", func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"ok":true}`))
	})

	c := New(srv.URL, "wrong")
	_, err := c.Health(context.Background())
	if err == nil {
		t.Fatal("expected error for wrong key")
	}
	if !Unauthorized(err) {
		t.Errorf("expected Unauthorized(err) to be true, got %v", err)
	}
}

func TestCaptureParsesResult(t *testing.T) {
	srv := newTestServer(t, "k", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/notes" {
			t.Errorf("unexpected %s %s", r.Method, r.URL.Path)
		}
		w.Write([]byte(`{"entry":{"id":"01ABC","title":"A thought","folder":"Ideas","tags":["x","y"]},"body":"hello"}`))
	})

	c := New(srv.URL, "k")
	res, err := c.Capture(context.Background(), "hello")
	if err != nil {
		t.Fatalf("Capture: %v", err)
	}
	if res.Entry.ID != "01ABC" || res.Entry.Title != "A thought" || res.Body != "hello" {
		t.Errorf("unexpected result: %+v", res)
	}
	if len(res.Entry.Tags) != 2 {
		t.Errorf("expected 2 tags, got %v", res.Entry.Tags)
	}
}

func TestBaseURLTrailingSlashTrimmed(t *testing.T) {
	c := New("https://example.aws/", "k")
	if c.baseURL != "https://example.aws" {
		t.Errorf("baseURL = %q", c.baseURL)
	}
}
