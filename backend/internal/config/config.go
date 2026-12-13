// Package config reads the server configuration from environment variables.
package config

import (
	"errors"
	"log/slog"
	"os"
)

// localDatabaseURL matches docker-compose.yml. It is only a convenience for local development;
// in production (APP_ENV=production) DATABASE_URL must be set explicitly.
const localDatabaseURL = "postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable"

type Config struct {
	Env         string // "development" (default) or "production"
	DatabaseURL string
	Port        string
}

func (c Config) IsProduction() bool {
	return c.Env == "production"
}

func Load() (Config, error) {
	cfg := Config{
		Env:         os.Getenv("APP_ENV"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		Port:        os.Getenv("PORT"), // Render sets PORT itself
	}

	if cfg.Env == "" {
		cfg.Env = "development"
	}
	if cfg.Port == "" {
		cfg.Port = "8080"
	}

	if cfg.DatabaseURL == "" {
		if cfg.IsProduction() {
			return cfg, errors.New("DATABASE_URL must be set in production")
		}
		cfg.DatabaseURL = localDatabaseURL
		slog.Info("DATABASE_URL not set, using the local docker-compose database")
	}

	return cfg, nil
}
