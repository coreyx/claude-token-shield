package render

import (
	"testing"
	"time"
)

// TestFormatWhen holds the Go date rule to the TypeScript one's cases.
func TestFormatWhen(t *testing.T) {
	ms := func(y int, mo time.Month, d, h, mi int) float64 {
		return float64(time.Date(y, mo, d, h, mi, 0, 0, time.UTC).UnixMilli())
	}
	now := ms(2026, 12, 15, 5, 3)
	cases := []struct {
		at   float64
		tz   int
		want string
	}{
		{ms(2026, 12, 15, 4, 0), -480, "20:00"},
		{ms(2026, 12, 13, 8, 7), -480, "12-13 00:07"},
		{ms(2026, 12, 13, 8, 7), 0, "12-13 08:07"},
		{now + 3_600_000, 0, "06:03"},
	}
	for _, c := range cases {
		if got := FormatWhen(c.at, now, c.tz); got != c.want {
			t.Errorf("FormatWhen(%v, tz %d) = %q, want %q", c.at, c.tz, got, c.want)
		}
	}
}
