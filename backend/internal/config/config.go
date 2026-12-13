// Package config reads the server configuration from environment variables.
package config

import (
	"log/slog"
	"os"
)

// localDatabaseURL matches docker-compose.yml. It is only a convenience for local development;
// production must set DATABASE_URL explicitly.
const localDatabaseURL = "postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable"

type Config struct {
	DatabaseURL string
	Port        string
}

func Load() Config {
	cfg := Config{
		DatabaseURL: os.Getenv("DATABASE_URL"),
		Port:        os.Getenv("PORT"),
	}

	if cfg.DatabaseURL == "" {
		cfg.DatabaseURL = localDatabaseURL
		slog.Info("DATABASE_URL not set, using the local docker-compose database")
	}
	if cfg.Port == "" {
		cfg.Port = "8080"
	}

	return cfg
}
