package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/vincenthuynh/no-thoughts-head-empty/packages/cli/internal/api"
	"github.com/vincenthuynh/no-thoughts-head-empty/packages/cli/internal/config"
)

// cmdDoctor checks configuration, connectivity, and auth (§11).
func cmdDoctor(_ []string) error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("loading config: %w", err)
	}

	fmt.Printf("API URL:   %s\n", orUnset(cfg.APIURL))
	fmt.Printf("API key:   %s\n", maskKey(cfg.APIKey))
	fmt.Printf("Vault dir: %s\n", cfg.VaultDir)

	if err := cfg.Validate(); err != nil {
		return err
	}

	// Vault dir is created lazily on first sync; just report its state here.
	if _, statErr := os.Stat(cfg.VaultDir); os.IsNotExist(statErr) {
		fmt.Println("Vault:     not created yet (will be created on first sync)")
	} else {
		fmt.Println("Vault:     present")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	client := api.New(cfg.APIURL, cfg.APIKey)
	health, err := client.Health(ctx)
	if err != nil {
		if api.Unauthorized(err) {
			return fmt.Errorf("auth failed (401): the API key was rejected")
		}
		return fmt.Errorf("health check failed: %w", err)
	}

	fmt.Printf("Health:    OK (service=%s version=%d)\n", health.Service, health.Version)
	fmt.Println("All checks passed.")
	return nil
}

// cmdCapture files a raw thought via POST /notes (§6). Text comes from the first
// argument or, if absent, stdin.
func cmdCapture(args []string) error {
	text, err := captureText(args)
	if err != nil {
		return err
	}
	if strings.TrimSpace(text) == "" {
		return fmt.Errorf("nothing to capture (pass text as an argument or via stdin)")
	}

	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("loading config: %w", err)
	}
	if err := cfg.Validate(); err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	client := api.New(cfg.APIURL, cfg.APIKey)
	res, err := client.Capture(ctx, text)
	if err != nil {
		if api.Unauthorized(err) {
			return fmt.Errorf("auth failed (401): the API key was rejected")
		}
		return err
	}

	fmt.Printf("Captured: %s\n", res.Entry.Title)
	fmt.Printf("  folder: %s\n", res.Entry.Folder)
	if len(res.Entry.Tags) > 0 {
		fmt.Printf("  tags:   %s\n", strings.Join(res.Entry.Tags, ", "))
	}
	fmt.Printf("  id:     %s\n", res.Entry.ID)
	return nil
}

// captureText returns the joined args, or stdin when no args are given.
func captureText(args []string) (string, error) {
	if len(args) > 0 {
		return strings.Join(args, " "), nil
	}
	data, err := io.ReadAll(os.Stdin)
	if err != nil {
		return "", fmt.Errorf("reading stdin: %w", err)
	}
	return string(data), nil
}

func orUnset(s string) string {
	if s == "" {
		return "(unset)"
	}
	return s
}

// maskKey shows only enough of the key to confirm which one is loaded.
func maskKey(key string) string {
	if key == "" {
		return "(unset)"
	}
	if len(key) <= 4 {
		return "****"
	}
	return "****" + key[len(key)-4:]
}
