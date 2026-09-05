// Command brain is the Go CLI for the second-brain vault (AGENT.md §11).
//
// A single static binary that talks to the Lambda API over HTTP and holds a
// local mirror of the vault for on-device search and graph work.
package main

import (
	"fmt"
	"os"
)

// version is overrideable at build time with -ldflags "-X main.version=...".
var version = "0.0.0-dev"

func main() {
	if len(os.Args) < 2 {
		usage(os.Stderr)
		os.Exit(2)
	}

	cmd, args := os.Args[1], os.Args[2:]
	var err error
	switch cmd {
	case "doctor":
		err = cmdDoctor(args)
	case "capture":
		err = cmdCapture(args)
	case "sync":
		err = notImplemented("sync", 2)
	case "search":
		err = notImplemented("search", 3)
	case "open":
		err = notImplemented("open", 2)
	case "edit":
		err = notImplemented("edit", 4)
	case "rm":
		err = notImplemented("rm", 4)
	case "rebuild":
		err = notImplemented("rebuild", 4)
	case "version", "--version", "-v":
		fmt.Printf("brain %s\n", version)
	case "help", "--help", "-h":
		usage(os.Stdout)
	default:
		fmt.Fprintf(os.Stderr, "unknown command: %s\n\n", cmd)
		usage(os.Stderr)
		os.Exit(2)
	}

	if err != nil {
		fmt.Fprintf(os.Stderr, "brain: %v\n", err)
		os.Exit(1)
	}
}

func usage(w *os.File) {
	fmt.Fprint(w, `brain — second-brain CLI

Usage:
  brain <command> [args]

Commands:
  capture "<text>"   capture a thought (also reads stdin)   [ready]
  doctor             check config, connectivity, and auth   [ready]
  sync               pull the vault from the API             [phase 2]
  search "<query>"   hybrid keyword + semantic search        [phase 3]
  open <id|title>    print a note                            [phase 2]
  edit <id>          edit a note in $EDITOR                  [phase 4]
  rm <id>            delete a note                           [phase 4]
  rebuild            rebuild manifest/embeddings/graph       [phase 4]
  version            print version
  help               show this help

Configuration (env overrides ~/.config/second-brain/config.json):
  BRAIN_API_URL   REST API Gateway base URL
  BRAIN_API_KEY   personal x-api-key value
  BRAIN_VAULT     local vault dir (default ~/.second-brain/vault)
`)
}

// notImplemented reports a command that is planned for a later build phase.
func notImplemented(name string, phase int) error {
	return fmt.Errorf("%q is not implemented yet (planned for phase %d)", name, phase)
}
