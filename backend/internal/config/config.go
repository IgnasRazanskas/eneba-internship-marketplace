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

// localJWTSecret signs session tokens during local development only. Anyone can read it here,
// so production refuses to start without its own JWT_SECRET.
const localJWTSecret = "local-development-only-secret-do-not-use-in-production"

// minJWTSecretLength is in bytes: HS256 should get a key at least as long as its 256-bit output.
const minJWTSecretLength = 32

type Config struct {
	Env         string // "development" (default) or "production"
	DatabaseURL string
	Port        string
	JWTSecret   string // signs the session cookie's token
}

func (c Config) IsProduction() bool {
	return c.Env == "production"
}

func Load() (Config, error) {
	cfg := Config{
		Env:         os.Getenv("APP_ENV"),
		DatabaseURL: os.Getenv("DATABASE_URL"),
		Port:        os.Getenv("PORT"), // Render sets PORT itself
		JWTSecret:   os.Getenv("JWT_SECRET"),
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

	if cfg.JWTSecret == "" {
		if cfg.IsProduction() {
			return cfg, errors.New("JWT_SECRET must be set in production")
		}
		cfg.JWTSecret = localJWTSecret
		slog.Info("JWT_SECRET not set, using the local development secret")
	}
	if len(cfg.JWTSecret) < minJWTSecretLength {
		return cfg, errors.New("JWT_SECRET must be at least 32 characters long")
	}

	return cfg, nil
}
