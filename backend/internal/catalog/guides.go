package catalog

// Product page copy that depends only on a product's platform, region and type: where the key works and
// how to redeem it. It lives here, next to the filter labels, so the frontend renders it instead of
// hardcoding it. Keys must match the CHECK constraints in migrations/0001_schema.sql.

// regionNotes explain each region in one sentence, shown under the region on the product page.
var regionNotes = map[string]string{
	"global":        "Can be activated in any country.",
	"europe":        "Can be activated in European countries only.",
	"north_america": "Can be activated in the United States and Canada only.",
}

// activationGuides are the steps to redeem a code on each platform.
var activationGuides = map[string]Activation{
	"steam": {
		Summary: "Activate on Steam",
		Steps: []string{
			"Install the Steam client and sign in, or create a free account.",
			"Open the Games menu and choose \"Activate a Product on Steam…\".",
			"Enter your key and follow the prompts. The game appears in your library.",
		},
	},
	"xbox": {
		Summary: "Redeem on Xbox / Microsoft Store",
		Steps: []string{
			"Go to redeem.microsoft.com and sign in with your Microsoft account.",
			"Enter the 25-character code and select Next.",
			"Confirm. Games and add-ons appear in your library, subscriptions and balance are added to your account.",
		},
	},
	"playstation": {
		Summary: "Redeem on PlayStation Store",
		Steps: []string{
			"Sign in to your PlayStation Network account on your console or at store.playstation.com.",
			"Open your profile menu and choose \"Redeem Codes\".",
			"Enter the code and confirm.",
		},
	},
	"nintendo": {
		Summary: "Redeem on Nintendo eShop",
		Steps: []string{
			"Open Nintendo eShop on your console and select the account to use.",
			"Choose \"Enter Code\" on the left side of the screen.",
			"Enter the 16-character code and confirm.",
		},
	},
	"ea_app": {
		Summary: "Activate in the EA app",
		Steps: []string{
			"Install the EA app and sign in with your EA account.",
			"Open the menu in the top-left corner and choose \"Redeem code\".",
			"Enter your key and confirm.",
		},
	},
	"ubisoft_connect": {
		Summary: "Activate in Ubisoft Connect",
		Steps: []string{
			"Install Ubisoft Connect and sign in with your Ubisoft account.",
			"Open the menu in the top-left corner and choose \"Activate a key\".",
			"Enter your key and confirm.",
		},
	},
}

// steamWalletGuide replaces the Steam guide for gift cards: wallet codes are redeemed in a different place
// than game keys. On every other platform the same "redeem code" screen handles both.
var steamWalletGuide = Activation{
	Summary: "Redeem on Steam",
	Steps: []string{
		"Sign in to Steam and open your account details.",
		"Choose \"Add funds to your Steam Wallet\", then \"Redeem a Steam Gift Card or Wallet Code\".",
		"Enter the code. The amount is added to your Steam Wallet.",
	},
}

// activationGuideFor returns the redeem steps for a product, or an empty guide for an unknown platform.
func activationGuideFor(platform, productType string) Activation {
	if platform == "steam" && productType == "gift_card" {
		return steamWalletGuide
	}
	guide, ok := activationGuides[platform]
	if !ok {
		return Activation{Steps: []string{}}
	}
	return guide
}
