// Package config reads the server configuration from environment variables.
package config

import (
	"errors"
	"log/slog"
	"net/url"
	"os"
	"strings"
)

// localDatabaseURL matches docker-compose.yml. It is only a convenience for local development;
// in production (APP_ENV=production) DATABASE_URL must be set explicitly.
const localDatabaseURL = "postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable"

// localJWTSecret signs session tokens during local development only. Anyone can read it here,
// so production refuses to start without its own JWT_SECRET.
const localJWTSecret = "local-development-only-secret-do-not-use-in-production"

// localSiteURL is the Vite dev server, where Stripe sends the buyer back after paying.
const localSiteURL = "http://localhost:5173"

// minJWTSecretLength is in bytes: HS256 should get a key at least as long as its 256-bit output.
const minJWTSecretLength = 32

type Config struct {
	Env         string // "development" (default) or "production"
	DatabaseURL string
	Port        string
	JWTSecret   string // signs the session cookie's token

	// SiteURL is the public address of the frontend, e.g. https://eneba-internship-marketplace.vercel.app.
	// Stripe's payment page sends the buyer back to pages under it.
	SiteURL string
	// StripeSecretKey calls the Stripe API. Test mode only (sk_test_...). Empty in development = checkout disabled.
	StripeSecretKey string
	// StripeWebhookSecret checks that webhook requests really come from Stripe (whsec_...).
	// Empty in development = the webhook endpoint is disabled; the success page still confirms payments.
	StripeWebhookSecret string
}

func (c Config) IsProduction() bool {
	return c.Env == "production"
}

func Load() (Config, error) {
	// Locally, secrets may come from a .env file. Production gets them only from the real environment.
	if os.Getenv("APP_ENV") != "production" {
		loadDotEnv()
	}

	cfg := Config{
		Env:                 os.Getenv("APP_ENV"),
		DatabaseURL:         os.Getenv("DATABASE_URL"),
		Port:                os.Getenv("PORT"), // Render sets PORT itself
		JWTSecret:           os.Getenv("JWT_SECRET"),
		SiteURL:             strings.TrimRight(os.Getenv("SITE_URL"), "/"),
		StripeSecretKey:     os.Getenv("STRIPE_SECRET_KEY"),
		StripeWebhookSecret: os.Getenv("STRIPE_WEBHOOK_SECRET"),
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

	if err := loadPaymentConfig(&cfg); err != nil {
		return cfg, err
	}
	return cfg, nil
}

// loadPaymentConfig checks the site URL and the Stripe settings. Production needs all three;
// locally a missing Stripe key only disables checkout.
func loadPaymentConfig(cfg *Config) error {
	if cfg.SiteURL == "" {
		if cfg.IsProduction() {
			return errors.New("SITE_URL must be set in production")
		}
		cfg.SiteURL = localSiteURL
	}
	if u, err := url.Parse(cfg.SiteURL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return errors.New("SITE_URL must be a full URL such as https://example.com")
	}

	if cfg.StripeSecretKey == "" {
		if cfg.IsProduction() {
			return errors.New("STRIPE_SECRET_KEY must be set in production")
		}
		slog.Warn("STRIPE_SECRET_KEY not set: checkout is disabled until a Stripe test key is added to .env")
	} else if !isStripeTestKey(cfg.StripeSecretKey) {
		// No real money, ever: a live key is a configuration mistake, so refuse to start.
		return errors.New("STRIPE_SECRET_KEY must be a Stripe test-mode key (sk_test_... or rk_test_...)")
	}

	if cfg.StripeWebhookSecret == "" {
		if cfg.IsProduction() {
			return errors.New("STRIPE_WEBHOOK_SECRET must be set in production")
		}
		slog.Info("STRIPE_WEBHOOK_SECRET not set: the Stripe webhook is disabled, payments are confirmed when the buyer returns")
	} else if !strings.HasPrefix(cfg.StripeWebhookSecret, "whsec_") {
		return errors.New("STRIPE_WEBHOOK_SECRET must start with whsec_")
	}
	return nil
}

func isStripeTestKey(key string) bool {
	return strings.HasPrefix(key, "sk_test_") || strings.HasPrefix(key, "rk_test_")
}
