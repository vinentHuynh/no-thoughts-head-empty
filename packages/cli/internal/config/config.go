// Package config loads the CLI's runtime configuration.
//
// Resolution order (later wins): an optional JSON config file, then environment
// variables. No secrets are ever written to disk by the CLI itself; the API key
// is expected to come from the environment or a file the user manages.
package config

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// Config is everything the CLI needs to talk to the API and find the local vault.
type Config struct {
	// APIURL is the REST API Gateway base, e.g. https://abc.execute-api.us-east-1.amazonaws.com/prod
	APIURL string `json:"apiUrl"`
	// APIKey is the personal key sent as the x-api-key header (§6).
	APIKey string `json:"apiKey"`
	// VaultDir is the local mirror of notes/ (§8). Defaults to ~/.second-brain/vault.
	VaultDir string `json:"vaultDir"`
}

// DefaultConfigPath is ~/.config/second-brain/config.json.
func DefaultConfigPath() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".config", "second-brain", "config.json")
}

func defaultVaultDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ".second-brain/vault"
	}
	return filepath.Join(home, ".second-brain", "vault")
}

// Load reads config from the default file (if present) then overlays env vars:
// BRAIN_API_URL, BRAIN_API_KEY, BRAIN_VAULT.
func Load() (Config, error) {
	cfg := Config{VaultDir: defaultVaultDir()}

	if path := DefaultConfigPath(); path != "" {
		if err := loadFile(path, &cfg); err != nil {
			return cfg, err
		}
	}

	if v := os.Getenv("BRAIN_API_URL"); v != "" {
		cfg.APIURL = v
	}
	if v := os.Getenv("BRAIN_API_KEY"); v != "" {
		cfg.APIKey = v
	}
	if v := os.Getenv("BRAIN_VAULT"); v != "" {
		cfg.VaultDir = v
	}

	return cfg, nil
}

// loadFile merges a JSON config file into cfg. A missing file is not an error.
func loadFile(path string, cfg *Config) error {
	data, err := os.ReadFile(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	return json.Unmarshal(data, cfg)
}

// Validate reports the first missing required field, if any.
func (c Config) Validate() error {
	if c.APIURL == "" {
		return errors.New("no API URL configured (set BRAIN_API_URL or apiUrl in config.json)")
	}
	if c.APIKey == "" {
		return errors.New("no API key configured (set BRAIN_API_KEY or apiKey in config.json)")
	}
	return nil
}
