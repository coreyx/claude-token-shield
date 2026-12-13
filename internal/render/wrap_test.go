package render

import (
	"reflect"
	"testing"
)

// TestWrap holds Wrap to wrap in plugin/core/render/format.ts: breaks at
// spaces, keeps inner spacing on the first line, indents later lines, and
// cuts only a word too wide for its line.
func TestWrap(t *testing.T) {
	cases := []struct {
		name        string
		text        string
		first, rest int
		indent      string
		want        []string
	}{
		{"fits", "short line", 20, 20, "  ", []string{"short line"}},
		{"breaks at a space", "one two three four", 9, 12, "  ", []string{"one two", "  three four"}},
		{"keeps aligned spacing", "a    b    c d", 11, 11, " ", []string{"a    b    c", " d"}},
		{"keeps leading spaces", "   lead text here", 12, 12, "   ", []string{"   lead text", "   here"}},
		{"cuts a long word", "abcdefghijklmnop", 6, 6, "", []string{"abcde…"}},
		{"cuts only the word that cannot break", "ok abcdefghijk", 6, 6, "", []string{"ok", "abcde…"}},
	}
	for _, c := range cases {
		if got := Wrap(c.text, c.first, c.rest, c.indent, "…"); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s: got %q, want %q", c.name, got, c.want)
		}
	}
}
