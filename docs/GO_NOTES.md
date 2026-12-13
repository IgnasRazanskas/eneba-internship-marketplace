# Go notes for a C# developer

Every Go idiom used in this codebase, mapped to what you'd write in C#. Each entry points to a real
file. This file grows as new idioms appear.

## Project structure

| Go | C# equivalent | Where |
|----|---------------|-------|
| **Module** (`go.mod`, `module marketplace`) | A solution plus its NuGet references. Imports are paths inside the module: `marketplace/internal/catalog`. | `backend/go.mod` |
| **Package** = a folder; every file in it shares one namespace | A namespace + assembly in one. No `using` per file for same-package code. | `internal/catalog/*.go` |
| **`internal/`** folder | `internal` access modifier at assembly level: code outside `backend/` can't import it. | `backend/internal/` |
| **Capitalized = public, lowercase = private** (to the package) | `public` vs `internal`/`private`. `NewRepo` is exported, `scanSummary` is not. | everywhere |
| **`cmd/api/main.go`** with `package main` + `func main()` | `Program.cs` with `static void Main`. | `cmd/api/main.go` |
| **`//go:embed *.sql`** | Embedded resources (`<EmbeddedResource>`), read via `embed.FS`. | `migrations/embed.go` |

## Types

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`struct`** | A `class`/`record` with fields only. Methods are declared outside it. | `catalog/model.go` |
| **Method with receiver** `func (r *Repo) ListProducts(...)` | An instance method; `r` is `this`. `*Repo` = method can mutate / avoids copying. | `catalog/repo.go` |
| **Value receiver** `func (c Config) IsProduction() bool` | A method on a small immutable value (like a `readonly struct` method): `c` is a copy, so it can't change the original. | `internal/config/config.go` |
| **Constructor function** `NewRepo(db) *Repo` | A constructor. Go has none built in, so `NewX` is the convention. | `catalog/repo.go` |
| **Dependency passing** `catalog.NewHandler(catalog.NewRepo(pool))` | Constructor injection, wired by hand in `main` instead of a DI container. | `cmd/api/main.go` |
| **Struct tags** `` `json:"minPriceCents"` `` | `[JsonPropertyName("minPriceCents")]`. | `catalog/model.go` |
| **Pointer as nullable** `*int64`, `*string` | `long?`, `string?`. `nil` → JSON `null`, SQL `NULL` scans into `nil`. | `ProductSummary.MinPriceCents` |
| **Zero values**: `0`, `""`, `false`, `nil` | `default(T)`. Variables are never "unassigned". | `var total int` in `repo.go` |
| **Embedding** `type ProductDetail struct { ProductSummary; ... }` | Like inheriting fields from a base class. The JSON flattens the embedded fields into the same object. | `catalog/model.go` |
| **Slices** `[]Offer` | `List<Offer>`. `append(s, x)` returns the (maybe re-allocated) slice, so you always reassign. | `repo.go` |
| **nil slice vs empty slice** | `nil` slice → JSON `null`; `[]Offer{}` → `[]`. We initialise to empty so the frontend always gets arrays. | `repo.go` |
| **Maps** `map[string]int{}` | `Dictionary<string,int>`. Missing key returns the zero value (`counts["x"]` → 0), no exception. | `repo.go` `facet()` |
| **"comma ok" lookup** `guide, ok := activationGuides[platform]` | `TryGetValue`: `ok` says whether the key was there, so a missing key and a zero value can be told apart. | `catalog/guides.go` |
| **Elided types in literals** `map[string]Activation{"steam": {Summary: ...}}` | Like target-typed `new()` in C#: inside a map or slice literal the element type is known, so `{...}` is enough. | `catalog/guides.go` |
| **`any`** | `object`. | `httpx.WriteJSON(v any)`, `sqlFilter.args []any` |
| **Type assertion** `id, ok := v.(int64)` | `if (v is long id)`: converts an `any` back to a concrete type; `ok` is false (and `id` is 0) instead of throwing when it isn't one. | `auth.UserID` |
| **Package-level `var` with an initializer** `var dummyHash, _ = hashPassword(...)` | A `static readonly` field: computed once when the program starts. | `auth/password.go` |
| **Empty struct as a unique key** `type contextKey struct{}` | A `private static readonly object Key = new()`: a key no other package can create, so nobody can collide with it. | `auth/session.go` |
| **Interfaces are implicit** | No `: IFoo`. A type satisfies an interface just by having the methods. `pgx.Row` (has `Scan`) is satisfied by both `QueryRow`'s result and `Rows`. | `scanSummary(row pgx.Row)` |
| **`const` block** | `const` fields. | `catalog/filters.go`, `params.go` |

## Errors (the biggest difference)

| Go | C# equivalent | Where |
|----|---------------|-------|
| **Errors are return values**: `items, total, err := repo.ListProducts(...)` then `if err != nil { return ... }` | Exceptions. Go makes the failure path explicit at every call. | everywhere |
| **Wrapping** `fmt.Errorf("count products: %w", err)` | `throw new X("count products", inner)`: adds context, keeps the original as `InnerException`. | `repo.go` |
| **Sentinel errors** `var ErrNotFound = errors.New("not found")` | A custom `NotFoundException` type. | `catalog/repo.go` |
| **`errors.Is(err, ErrNotFound)`** | `catch (NotFoundException)`: also matches when wrapped. | `catalog/handler.go` |
| **`errors.As(err, &pgErr)`** | `catch (PostgresException ex) when (ex.SqlState == "23505")`: finds an error of a given *type* in the wrap chain and gives you that typed value. (`errors.Is` compares with one specific value instead.) | `auth/repo.go` `CreateUser` |
| **Custom error type** `type OutOfStockError struct{...}` + `func (e *OutOfStockError) Error() string` | A custom `Exception` subclass with extra properties. Any type with an `Error() string` method *is* an error (implicit interface). The handler gets the details back with `errors.As(err, &outOfStock)`. | `orders/model.go`, `orders/handler.go` |
| **`switch { case errors.As(err, &x): ... case err != nil: ... }`** | A `catch` chain: one `case` per kind of error, the generic one last. | `orders/handler.go` `checkout` |
| **`panic`** | An unrecoverable crash. Not used for normal errors. | — |

## Control flow and resources

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`defer rows.Close()`** | `using var rows = ...` / `finally`. Runs when the function returns, however it returns. | `repo.go` |
| **`defer tx.Rollback(ctx)` + `tx.Commit(ctx)`** | `using var tx = BeginTransaction(); ...; tx.Commit();`: dispose rolls back if commit never happened. | `database/migrate.go` |
| **`for rows.Next() { rows.Scan(&a, &b) }`** | `while (reader.Read()) { a = reader.GetX(0); }`. `&a` passes a pointer so `Scan` can write into it, like `out`. | `repo.go` |
| **Multiple return values** `(T, error)` | `out` params or tuples `(T, Exception?)`. | everywhere |
| **`if v, err := f(); err != nil {}`** | Declares variables scoped to the `if`, like `if (TryX(out var v))`. | `params.go` |
| **Only `for`, no `while`** | `for cond {}` is `while (cond)`, `for {}` is `while (true)`. | `for rows.Next()` in `repo.go` |
| **`for _, name := range names`** | `foreach (var name in names)`. `range` yields `(index, value)`; `_` discards the index. | `database/migrate.go` |
| **`switch s := q.Get("sort"); { case s == "": ... }`** | A `switch` with no value after it is an `if / else if` chain: each `case` is a boolean. The `s := ...;` part declares `s` for the switch only. Cases don't fall through, so no `break`. | `catalog/params.go` |
| **Named return value** `func addSearch(...) (rank string)` | Like naming the return in a doc comment: it documents what the `string` means. We still `return x` explicitly. | `catalog/search.go` |

## Strings and text

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`string` is bytes (UTF-8)**, `len(s)` counts bytes | A C# `string` is UTF-16 chars. In Go, `len("ö") == 2`. | `catalog/search.go` |
| **`utf8.RuneCountInString(s)`** | `s.EnumerateRunes().Count()`: counts characters (runes), not bytes. Used for length limits. | `normalizeQuery` |
| **`utf8.ValidString(s)`** | Checking for invalid UTF-8 bytes. A Go string can hold any bytes; Postgres rejects invalid UTF-8, so we check first and answer 400. | `normalizeQuery` |
| **`strings.Join(strings.Fields(s), " ")`** | `string.Join(" ", s.Split((char[])null, RemoveEmptyEntries))`: trims and collapses whitespace. | `normalizeQuery` |
| **`fmt.Sprintf("%[1]s = %[2]s", a, b)`** | `string.Format("{0} = {1}", a, b)`: `%[n]s` picks argument n, so one argument can be used several times. | `searchRank` |
| **`key, value, ok := strings.Cut(line, "=")`** | `line.Split('=', 2)` with a check that there were two parts. | `config/dotenv.go` |
| **`os.LookupEnv(key)`** vs `os.Getenv(key)` | `Environment.GetEnvironmentVariable(key) is null`: `LookupEnv` tells "not set" apart from "set to empty". | `config/dotenv.go` |

## Pointers and slices

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`byOrder[id] = &orders[i]`**: a pointer to a slice element | A `ref` local to an array element: changing `byOrder[id].Items` changes `orders[i]`. Take such pointers only after the slice stops growing: `append` may move the elements to a new array, leaving old pointers behind. | `orders/repo.go` `attachItems` |

## Concurrency and lifetime

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`context.Context`** as first param | `CancellationToken` (plus deadlines and request-scoped values). Each HTTP request has `r.Context()`, cancelled if the client disconnects. | everywhere |
| **`signal.NotifyContext(ctx, os.Interrupt, SIGTERM)`** | `IHostApplicationLifetime.ApplicationStopping`: a token cancelled on Ctrl+C or shutdown. | `cmd/api/main.go` |
| **`go func() { ... }()`** | `Task.Run(() => ...)`. A goroutine is a very cheap thread. | graceful shutdown in `main.go` |
| **`<-ctx.Done()`** | `await Task.Delay(Infinite, token)`: blocks until the context is cancelled. | `main.go` |
| **`context.WithTimeout(...)` + `defer cancel()`** | `new CancellationTokenSource(TimeSpan)`, disposed at the end. | `healthHandler`, shutdown |
| **`context.WithoutCancel(r.Context())`** | Passing `CancellationToken.None` instead of `HttpContext.RequestAborted` (but keeping the request's values): once keys are reserved, checkout finishes even if the buyer closes the tab. | `orders/handler.go` `checkout` |
| **`sync.WaitGroup`** (`Add`, `Done`, `Wait`) | `await Task.WhenAll(tasks)`: waits until every goroutine has finished. | `TestConcurrentCheckoutForTheLastKey` |
| **Closing a channel as a start signal**: goroutines block on `<-start`, then `close(start)` releases all of them at once | A `ManualResetEventSlim` / `TaskCompletionSource` every task awaits before running, so they really start together. | `orders/lifecycle_test.go` |
| **Loop variables are per-iteration** (Go 1.22+): `for i, buyer := range buyers { go func() { use(i, buyer) }() }` is safe | Like C# 5+'s `foreach`: each closure captures its own copy. (Older Go shared one variable, a classic bug.) | `lifecycle_test.go` |
| **`sync.Mutex`** `mu.Lock(); defer mu.Unlock()` | `lock (obj) { ... }`. | fake Stripe in `orders/payment_test.go` |
| **`atomic.Int64`** `.Add(1)` | `Interlocked.Increment(ref n)`: a counter safe to bump from many goroutines. | `fixtureSeq` in `lifecycle_test.go` |
| **net/http serves each request on its own goroutine** | ASP.NET Core's thread pool. Handlers must be safe to run in parallel. `pgxpool.Pool` is. | `main.go` |

## HTTP

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`http.ServeMux`** with `"GET /api/products/{slug}"` (Go 1.22+) | Minimal APIs: `app.MapGet("/api/products/{slug}", ...)`. | `catalog/handler.go` |
| **`r.PathValue("slug")`** | A route parameter `string slug`. | `handler.go` |
| **`r.URL.Query().Get("sort")`** | `[FromQuery] string sort` / `Request.Query["sort"]`. | `catalog/params.go` |
| **Handler** `func(w http.ResponseWriter, r *http.Request)` | `async Task Handle(HttpContext ctx)`: you write the status and body yourself. | `handler.go` |
| **Middleware** `func LogRequests(next http.Handler) http.Handler` | `app.Use(async (ctx, next) => { ...; await next(); })`. | `httpx/middleware.go` |
| **Wrapping `ResponseWriter` to capture the status** | A custom `HttpResponse` decorator. | `statusRecorder` |
| **Closures returning handlers** `healthHandler(pool) http.HandlerFunc` | A lambda capturing `pool`. | `main.go` |
| **Per-route middleware** `sessions.RequireUser(h.listOrders)` | `[Authorize]` on one endpoint, or `.RequireAuthorization()` on a minimal API route: a function that wraps a handler and decides whether to call it. | `auth/session.go` |
| **`context.WithValue(ctx, key, id)` + `r.WithContext(ctx)`** | `HttpContext.Items["UserId"] = id` (or `HttpContext.User`): middleware attaches request-scoped data that the handler reads later. | `RequireUser` / `auth.UserID` |
| **`http.SetCookie(w, &http.Cookie{HttpOnly: true, ...})`** | `Response.Cookies.Append(name, value, new CookieOptions { HttpOnly = true, ... })`. | `auth/session.go` |
| **`json.NewDecoder(http.MaxBytesReader(...)).Decode(&dst)`** | `[FromBody]` model binding with a request size limit. `DisallowUnknownFields` makes a misspelled field a 400 instead of being ignored. | `httpx.ReadJSON` |
| **`io.ReadAll(http.MaxBytesReader(...))`** | `await new StreamReader(Request.Body).ReadToEndAsync()` with a size cap. The webhook needs the raw bytes, because the signature is computed over exactly them. | `orders/payment.go` `stripeWebhook` |
| **`&http.Client{Timeout: 20 * time.Second}`** + `http.NewRequestWithContext(ctx, ...)` + `client.Do(req)` | `new HttpClient { Timeout = TimeSpan.FromSeconds(20) }` + `SendAsync(request, token)`. One client is reused for all calls. | `stripe/client.go` |
| **`url.Values{}` + `form.Set(k, v)` + `form.Encode()`** | `new FormUrlEncodedContent(dictionary)`: an `application/x-www-form-urlencoded` body, which is what Stripe's API takes. | `stripe/client.go` |
| **`json.RawMessage`** | `JsonElement`: keeps a part of the JSON undecoded until you know what type it is (a webhook event's `data.object`). | `stripe/webhook.go` |
| **Anonymous struct for one-off decoding** `var answer struct { Error struct { Message string } }` | An anonymous type / a private record used once: no need to name a type for a shape read in one place. | `stripe/client.go` `call` |
| **`hmac.New(sha256.New, key)` + `hmac.Equal(a, b)`** | `new HMACSHA256(key).ComputeHash(...)` + `CryptographicOperations.FixedTimeEquals(a, b)`: the comparison takes the same time however many bytes match. | `stripe/webhook.go` |
| **`httptest.NewServer(handler)`** | A fake HTTP server on a random local port, like WireMock.Net or `WebApplicationFactory`: tests point the Stripe client at it. | `stripe/stripe_test.go`, `orders/payment_test.go` |

## Database (pgx)

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`pgxpool.Pool`** | `NpgsqlDataSource`: a thread-safe connection pool, created once and shared. | `database/database.go` |
| **`pool.QueryRow(ctx, sql, args...).Scan(&x)`** | `ExecuteScalar` / Dapper `QuerySingle`. | `repo.go` |
| **`$1, $2` placeholders** | `@p1` parameters in Npgsql. Never concatenate user input. | `catalog/filters.go` |
| **`args...`** (spread a slice into variadic params) | `params object[] args`. | `r.db.Query(ctx, sql, f.args...)` |
| **Go `[]string` → Postgres `text[]`** for `= ANY($1)` | Npgsql array parameters. | `buildFilter` |
| **`pgx.ErrNoRows`** | `QuerySingle` throwing on "sequence contains no elements". | `ProductBySlug` |
| **`INSERT ... RETURNING id`** + `QueryRow(...).Scan(&id)` | `ExecuteScalar` on `INSERT ... RETURNING id` (or `SCOPE_IDENTITY()` in SQL Server). | `auth/repo.go` `CreateUser` |
| **`tx, err := pool.Begin(ctx)`; `defer tx.Rollback(ctx)`; pass `pgx.Tx` to helpers; `tx.Commit(ctx)`** | `await using var tx = await conn.BeginTransactionAsync()` passed to helper methods; any early `return` rolls back. | `orders/lifecycle.go` |
| **`tag, err := tx.Exec(...)`; `tag.RowsAffected()`** | The `int` returned by `ExecuteNonQuery()`: how many rows the UPDATE changed (here: how many keys were reserved). | `reserveKeys` |
| **Read all rows before the next query** in a transaction | Like a `DataReader` with MARS off: one connection runs one command at a time, so collect rows into a slice first. | `itemsToDeliver` |
| **Scanning `jsonb` into `json.RawMessage`** | Reading a `jsonb` column as a `JsonElement` you pass on untouched: the homepage returns each block's `config` as stored, because only that block type knows its shape. | `homepage/homepage.go` |
| **Exported SQL fragment + row collector** `catalog.SummaryColumns`, `catalog.CollectSummaries(rows)` | A shared Dapper column list + mapper: other packages write their own `WHERE`/`ORDER BY` but read product cards the one way. | `blocks/bestsellers/bestsellers.go` |
| **`make_interval(secs => $4)`** with a `float64` argument | Passing a `TimeSpan` as SQL `interval`: computed with the database clock, the same clock `now()` in the `sellable_keys` view uses. | `reserveKeys` |

## Testing

| Go | C# equivalent | Where |
|----|---------------|-------|
| **`foo_test.go`** next to the code, same package | A test project, but the tests live beside the code and can call unexported functions (like `InternalsVisibleTo`). | `catalog/params_test.go` |
| **`func TestX(t *testing.T)`** + `go test ./...` | An xUnit `[Fact]` + `dotnet test`. Any function named `TestXxx` taking `*testing.T` is a test. | `params_test.go` |
| **Table-driven tests**: a slice of anonymous structs + `t.Run(tt.name, ...)` | `[Theory]` with `[InlineData]` / `MemberData`: one test body, many named cases. | `TestParseListParamsSearch` |
| **`t.Errorf` vs `t.Fatalf`** | `Errorf` records a failure and keeps going (like a soft assert); `Fatalf` stops this test case (like `Assert.Fail`). No assertion library needed. | `params_test.go` |
| **`httptest.NewRecorder()` / `httptest.NewRequest(...)`** | `DefaultHttpContext` in ASP.NET Core unit tests: call a handler directly, with no server or network, and inspect the status, headers and cookies it wrote. | `auth/auth_test.go` |
| **`func TestMain(m *testing.M)`** | `[AssemblyInitialize]` / an xUnit collection fixture: runs once around all tests of the package (create the test database, `m.Run()`, drop it). | `orders/lifecycle_test.go` |
| **`t.Skipf(...)`** | `Skip.If(...)` / `[Fact(Skip = ...)]` decided at runtime: database tests skip when no database is reachable. | `testRepo` |
| **`t.Helper()`** | Marks a helper so a failure is reported at the caller's line, not inside the helper. No direct C# equivalent. | fixtures in `lifecycle_test.go` |
| **`t.Cleanup(func)`** | `IDisposable` on the test class: runs after the test (here: stops the fake server). | `stripe/stripe_test.go` |
| **External test package** `package blocks_test` in `internal/blocks` | A separate test assembly without `InternalsVisibleTo`: it sees only exported names, and it may import packages that import `blocks` (the block subpackages), which the `blocks` package itself can't do without an import cycle. | `blocks/blocks_test.go` |
| **`slices.Equal(got, want)`** | `got.SequenceEqual(want)`: same length and same elements in the same order. | `homepage/homepage_test.go` |
| **`for range 3 { ... }`** (Go 1.22+) | `for (var i = 0; i < 3; i++)` when `i` isn't needed: `range` over an integer counts 0..n-1. | `TestHomepageBreaksPositionTiesByID` |
| **`t.Run(name, func)` for steps of one scenario** | Nested test cases: each subtest passes or fails on its own and shows by name in the output. | `TestExpiredReservation` |
