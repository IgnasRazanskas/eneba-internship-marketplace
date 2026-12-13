package catalog

// The allowed values for each filter, in display order, with their UI labels.
// These must match the CHECK constraints in migrations/0001_schema.sql.
// The frontend never hardcodes these: it renders what the API returns.

var platforms = []Option{
	{Value: "steam", Label: "Steam"},
	{Value: "xbox", Label: "Xbox"},
	{Value: "playstation", Label: "PlayStation"},
	{Value: "nintendo", Label: "Nintendo"},
	{Value: "ea_app", Label: "EA app"},
	{Value: "ubisoft_connect", Label: "Ubisoft Connect"},
}

var regions = []Option{
	{Value: "global", Label: "Global"},
	{Value: "europe", Label: "Europe"},
	{Value: "north_america", Label: "North America"},
}

var productTypes = []Option{
	{Value: "game", Label: "Games"},
	{Value: "gift_card", Label: "Gift cards"},
	{Value: "dlc", Label: "DLC"},
	{Value: "subscription", Label: "Subscriptions"},
}

// PlatformOption and RegionOption label a stored value for other packages (orders shows the platform
// and region of what was bought), so every label stays defined here.
func PlatformOption(value string) Option { return findOption(platforms, value) }
func RegionOption(value string) Option   { return findOption(regions, value) }

// findOption returns the option with the given value, or a fallback that shows the raw value.
func findOption(options []Option, value string) Option {
	for _, o := range options {
		if o.Value == value {
			return o
		}
	}
	return Option{Value: value, Label: value}
}

func isValidOption(options []Option, value string) bool {
	for _, o := range options {
		if o.Value == value {
			return true
		}
	}
	return false
}
