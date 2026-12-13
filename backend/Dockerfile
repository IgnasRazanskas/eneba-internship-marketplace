# Multi-stage build: compile in a full Go image, run in a tiny image that contains only the binary.
# Migrations are embedded in the binary (go:embed), so nothing else needs to be copied.

# --- build stage ---
FROM golang:1.27-alpine AS build
WORKDIR /src

# Download dependencies first so this layer is cached when only source code changes.
COPY go.mod go.sum ./
RUN go mod download

COPY . .
# CGO_ENABLED=0 → fully static binary that runs without libc.
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

# --- run stage ---
# distroless/static: no shell or package manager, but includes CA certificates (needed for TLS to Neon/Stripe).
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/api /api
USER nonroot:nonroot
ENV APP_ENV=production
EXPOSE 8080
ENTRYPOINT ["/api"]
