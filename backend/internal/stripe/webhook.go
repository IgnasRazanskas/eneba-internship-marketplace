package stripe

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"
)

// Event is a webhook notification, e.g. type "checkout.session.completed" with the session in Data.Object.
type Event struct {
	ID   string `json:"id"`
	Type string `json:"type"`
	Data struct {
		Object json.RawMessage `json:"object"` // decoded later, once Type says what it is
	} `json:"data"`
}

// Webhook event types this app handles.
const (
	EventSessionCompleted = "checkout.session.completed"
	EventSessionExpired   = "checkout.session.expired"
)

// signatureTolerance is how old a signed webhook may be. Rejecting old ones stops a recorded
// request from being replayed later (the timestamp is part of what is signed).
const signatureTolerance = 5 * time.Minute

var ErrInvalidSignature = errors.New("stripe: invalid webhook signature")

// VerifyWebhook checks that payload really comes from Stripe and returns the event in it.
//
// Stripe signs every webhook with the endpoint's secret and sends the result in the Stripe-Signature
// header: "t=<unix time>,v1=<hex HMAC-SHA256 of "<t>.<payload>">". Only someone who knows the secret
// can compute that value, so a matching signature proves the sender. During a secret rotation the
// header carries several v1 values; any one of them may match.
func VerifyWebhook(payload []byte, signatureHeader, secret string, now time.Time) (Event, error) {
	var timestamp string
	var signatures [][]byte
	for _, part := range strings.Split(signatureHeader, ",") {
		key, value, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		switch key {
		case "t":
			timestamp = value
		case "v1":
			if sig, err := hex.DecodeString(value); err == nil {
				signatures = append(signatures, sig)
			}
		}
	}
	if timestamp == "" || len(signatures) == 0 {
		return Event{}, ErrInvalidSignature
	}

	unix, err := strconv.ParseInt(timestamp, 10, 64)
	if err != nil {
		return Event{}, ErrInvalidSignature
	}
	if age := now.Sub(time.Unix(unix, 0)); age > signatureTolerance || age < -signatureTolerance {
		return Event{}, ErrInvalidSignature
	}

	expected := sign(payload, timestamp, secret)
	valid := false
	for _, sig := range signatures {
		// hmac.Equal takes the same time whether the first or the last byte differs, so response
		// timing can't be used to guess a valid signature byte by byte.
		if hmac.Equal(sig, expected) {
			valid = true
			break
		}
	}
	if !valid {
		return Event{}, ErrInvalidSignature
	}

	var event Event
	if err := json.Unmarshal(payload, &event); err != nil {
		return Event{}, errors.New("stripe: webhook payload is not a JSON event")
	}
	return event, nil
}

// sign computes HMAC-SHA256("<timestamp>.<payload>") with the webhook secret, the way Stripe does.
func sign(payload []byte, timestamp, secret string) []byte {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(timestamp))
	mac.Write([]byte("."))
	mac.Write(payload)
	return mac.Sum(nil)
}
