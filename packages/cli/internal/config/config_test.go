package config

import (
	"path/filepath"
	"testing"
)

func TestLoadEnvOverrides(t *testing.T) {
	// Point HOME at an empty dir so no real config.json interferes.
	tmp := t.TempDir()
	t.Setenv("HOME", tmp)
	t.Setenv("BRAIN_API_URL", "https://example.lambda-url.aws")
	t.Setenv("BRAIN_API_KEY", "secret")
	t.Setenv("BRAIN_VAULT", "/tmp/vault")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	if cfg.APIURL != "https://example.lambda-url.aws" {
		t.Errorf("APIURL = %q", cfg.APIURL)
	}
	if cfg.APIKey != "secret" {
		t.Errorf("APIKey = %q", cfg.APIKey)
	}
	if cfg.VaultDir != "/tmp/vault" {
		t.Errorf("VaultDir = %q", cfg.VaultDir)
	}
}

func TestLoadDefaultVault(t *testing.T) {
	tmp := t.TempDir()
	t.Setenv("HOME", tmp)
	t.Setenv("BRAIN_API_URL", "")
	t.Setenv("BRAIN_API_KEY", "")
	t.Setenv("BRAIN_VAULT", "")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load: %v", err)
	}
	want := filepath.Join(tmp, ".second-brain", "vault")
	if cfg.VaultDir != want {
		t.Errorf("VaultDir = %q, want %q", cfg.VaultDir, want)
	}
}

func TestValidate(t *testing.T) {
	if err := (Config{}).Validate(); err == nil {
		t.Error("empty config should fail validation")
	}
	if err := (Config{APIURL: "x"}).Validate(); err == nil {
		t.Error("missing API key should fail validation")
	}
	if err := (Config{APIURL: "x", APIKey: "y"}).Validate(); err != nil {
		t.Errorf("valid config failed: %v", err)
	}
}
