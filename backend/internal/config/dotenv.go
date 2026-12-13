package config

import (
	"log/slog"
	"os"
	"strings"
)

// dotEnvPaths are where a local .env file is looked for: the current folder, then its parent
// (the server is usually started from backend/, and .env sits in the repository root next to .env.example).
var dotEnvPaths = []string{".env", "../.env"}

// loadDotEnv copies KEY=VALUE lines from the first .env file it finds into the process environment.
// Development only: it lets secrets such as the Stripe test key live in a gitignored file instead of
// the shell. A variable that is already set in the real environment is never overwritten.
func loadDotEnv() {
	for _, path := range dotEnvPaths {
		data, err := os.ReadFile(path)
		if err != nil {
			continue // no file here, try the next place
		}

		for _, line := range strings.Split(string(data), "\n") {
			line = strings.TrimSpace(line)
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			key, value, ok := strings.Cut(line, "=")
			if !ok {
				continue
			}
			key = strings.TrimSpace(key)
			value = unquote(strings.TrimSpace(value))
			if _, alreadySet := os.LookupEnv(key); !alreadySet {
				os.Setenv(key, value)
			}
		}
		// Only the file name is logged, never its contents.
		slog.Info("loaded environment variables from file", "path", path)
		return
	}
}

// unquote removes one pair of matching surrounding quotes: "abc" or 'abc' → abc.
func unquote(s string) string {
	if len(s) >= 2 && (s[0] == '"' || s[0] == '\'') && s[len(s)-1] == s[0] {
		return s[1 : len(s)-1]
	}
	return s
}
