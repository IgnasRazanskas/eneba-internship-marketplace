// Command api is the marketplace HTTP server.
// Startup order: config → database → migrations → routes → listen.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"marketplace/internal/auth"
	"marketplace/internal/blocks/bestsellers"
	"marketplace/internal/blocks/deals"
	"marketplace/internal/blocks/herobanner"
	"marketplace/internal/blocks/newreleases"
	"marketplace/internal/catalog"
	"marketplace/internal/config"
	"marketplace/internal/database"
	"marketplace/internal/homepage"
	"marketplace/internal/httpx"
	"marketplace/internal/orders"
	"marketplace/internal/stripe"
	"marketplace/migrations"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	slog.Info("starting", "env", cfg.Env)

	// ctx is cancelled on Ctrl+C or SIGTERM (what Render sends on deploy), which triggers a graceful shutdown.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := database.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := database.Migrate(ctx, pool, migrations.FS); err != nil {
		return err
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", healthHandler(pool))
	catalog.NewHandler(catalog.NewRepo(pool)).Register(mux)

	// Homepage: the layout (which blocks, in which order) and one endpoint per block type.
	homepage.NewHandler(pool).Register(mux)
	herobanner.NewHandler(pool).Register(mux)
	bestsellers.NewHandler(pool).Register(mux)
	deals.NewHandler(pool).Register(mux)
	newreleases.NewHandler(pool).Register(mux)

	// Session cookies are Secure (HTTPS only) in production; the local dev server is plain HTTP.
	sessions := auth.NewSessions(cfg.JWTSecret, cfg.IsProduction())
	auth.NewHandler(auth.NewRepo(pool), sessions).Register(mux)

	// Without a Stripe key (allowed only in development) checkout answers 503; the rest of the shop works.
	var payments *stripe.Client
	if cfg.StripeSecretKey != "" {
		payments = stripe.NewClient(cfg.StripeSecretKey)
	}
	orders.NewHandler(orders.NewRepo(pool), sessions, payments, cfg.StripeWebhookSecret, cfg.SiteURL).Register(mux)

	// Any other /api path gets a JSON 404 instead of Go's plain-text one.
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteError(w, http.StatusNotFound, "not found")
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           httpx.LogRequests(mux),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	// Runs in the background: waits for the shutdown signal, then lets in-flight requests finish.
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil {
			slog.Error("graceful shutdown failed", "err", err)
		}
	}()

	slog.Info("listening", "addr", "http://localhost:"+cfg.Port)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// healthHandler reports whether the server is up and can reach the database.
func healthHandler(pool *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		if err := pool.Ping(ctx); err != nil {
			httpx.WriteJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "database unavailable"})
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}
}
