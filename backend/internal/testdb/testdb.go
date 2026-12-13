// Package testdb gives database tests a throwaway Postgres database with every migration applied.
//
// It connects to the docker-compose database (or TEST_DATABASE_URL), creates a new database with a
// unique name next to it, and drops that database again when the tests finish. Tests never touch the
// development data, and two test runs at once don't see each other.
package testdb

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/database"
	"marketplace/migrations"
)

// defaultURL is the docker-compose database. The test database is created on the same server.
const defaultURL = "postgres://marketplace:marketplace@localhost:5433/marketplace?sslmode=disable"

// Create makes a fresh, migrated database and returns a pool for it plus a function that closes the
// pool and drops the database. It returns an error when no Postgres server is reachable, so callers
// can skip their database tests instead of failing.
func Create(ctx context.Context) (*pgxpool.Pool, func(), error) {
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		adminURL = defaultURL
	}

	admin, err := pgx.Connect(ctx, adminURL)
	if err != nil {
		return nil, nil, fmt.Errorf("connect to %s (is `docker compose up -d` running?): %w", redact(adminURL), err)
	}
	defer admin.Close(ctx)

	// The name is built from numbers only, so putting it into the SQL text is safe.
	// (CREATE DATABASE can't take a $1 parameter.)
	name := fmt.Sprintf("marketplace_test_%d_%d", os.Getpid(), time.Now().UnixNano())
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		return nil, nil, fmt.Errorf("create test database: %w", err)
	}

	drop := func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		conn, err := pgx.Connect(ctx, adminURL)
		if err != nil {
			return
		}
		defer conn.Close(ctx)
		conn.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)")
	}

	testURL, err := url.Parse(adminURL)
	if err != nil {
		drop()
		return nil, nil, err
	}
	testURL.Path = "/" + name

	pool, err := database.Connect(ctx, testURL.String())
	if err != nil {
		drop()
		return nil, nil, err
	}
	if err := database.Migrate(ctx, pool, migrations.FS); err != nil {
		pool.Close()
		drop()
		return nil, nil, fmt.Errorf("migrate test database: %w", err)
	}

	cleanup := func() {
		pool.Close()
		drop()
	}
	return pool, cleanup, nil
}

// redact hides the password in a connection URL before it goes into an error message.
func redact(rawURL string) string {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "the test database"
	}
	return u.Redacted()
}
