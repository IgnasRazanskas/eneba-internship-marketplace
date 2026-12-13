package catalog

import "testing"

// Adding a platform or region to labels.go without its product page copy would show an empty section.
// These tests fail first, so the two files can't drift apart.

func TestEveryPlatformHasActivationGuide(t *testing.T) {
	for _, p := range platforms {
		for _, pt := range productTypes {
			guide := activationGuideFor(p.Value, pt.Value)
			if guide.Summary == "" || len(guide.Steps) == 0 {
				t.Errorf("no activation guide for platform %q, type %q", p.Value, pt.Value)
			}
		}
	}
}

func TestEveryRegionHasNote(t *testing.T) {
	for _, r := range regions {
		if regionNotes[r.Value] == "" {
			t.Errorf("no region note for %q", r.Value)
		}
	}
}

func TestSteamGiftCardUsesWalletGuide(t *testing.T) {
	if got := activationGuideFor("steam", "gift_card"); got.Summary != steamWalletGuide.Summary {
		t.Errorf("steam gift card guide = %q, want the wallet guide", got.Summary)
	}
	if got := activationGuideFor("steam", "game"); got.Summary != activationGuides["steam"].Summary {
		t.Errorf("steam game guide = %q, want the key guide", got.Summary)
	}
}
