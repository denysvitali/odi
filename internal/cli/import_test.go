package cli

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"testing/iotest"

	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/stretchr/testify/require"

	"github.com/denysvitali/odi/pkg/indexer"
	"github.com/denysvitali/odi/pkg/models"
)

type importBackend struct {
	failThrough int
	calls       atomic.Int32
	flushes     int
	flushErr    error
	cancel      context.CancelFunc
}

func (*importBackend) Ping(context.Context) error { return nil }
func (*importBackend) Close() error               { return nil }
func (b *importBackend) Flush(context.Context) error {
	b.flushes++
	return b.flushErr
}
func (b *importBackend) ProcessPage(_ context.Context, page models.ScannedPage) error {
	b.calls.Add(1)
	if b.cancel != nil {
		b.cancel()
	}
	if page.SequenceID <= b.failThrough {
		return errors.New("private upstream message")
	}
	return nil
}

func TestIndexDirectoryFlushesAfterPageFailures(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"a.jpg", "b.PNG", "ignored.txt"} {
		require.NoError(t, os.WriteFile(filepath.Join(dir, name), []byte("synthetic"), 0600))
	}
	flushErr := errors.New("synthetic flush failure")
	for _, tc := range []struct {
		name        string
		failThrough int
		flushErr    error
		want        string
	}{
		{"success", 0, nil, ""},
		{"partial", 1, nil, "errors=1 files=2"},
		{"total", 2, nil, "errors=2 files=2"},
		{"flush", 0, flushErr, "flush scan"},
		{"combined", 1, flushErr, "errors=1 files=2"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := &importBackend{failThrough: tc.failThrough, flushErr: tc.flushErr}
			err := indexDirectory(t.Context(), b, dir, 2)
			if tc.want == "" {
				require.NoError(t, err)
			} else {
				require.ErrorContains(t, err, tc.want)
				require.NotContains(t, err.Error(), "private")
			}
			if tc.flushErr != nil {
				require.ErrorIs(t, err, tc.flushErr)
			}
			require.Equal(t, int32(2), b.calls.Load())
			require.Equal(t, 1, b.flushes)
		})
	}
	t.Run("cancel", func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		b := &importBackend{cancel: cancel}
		require.ErrorIs(t, indexDirectory(ctx, b, dir, 1), context.Canceled)
		require.Equal(t, int32(1), b.calls.Load())
		require.Equal(t, 1, b.flushes)
	})

	require.NoError(t, os.Symlink(filepath.Join(dir, "missing"), filepath.Join(dir, "c.jpg")))
	b := &importBackend{}
	require.ErrorContains(t, indexDirectory(t.Context(), b, dir, 2), "errors=1 files=3")
	require.Equal(t, int32(2), b.calls.Load())
	require.Equal(t, 1, b.flushes)
}

type pdfIndexer struct {
	duplicate bool
	released  []string
}

func (p *pdfIndexer) ReserveContentDigest(context.Context, string, string) (indexer.ContentDigestReservation, error) {
	return indexer.ContentDigestReservation{Reserved: !p.duplicate}, nil
}

func (p *pdfIndexer) ReleaseContentDigest(_ context.Context, _ string, id string) error {
	p.released = append(p.released, id)
	return nil
}

func (*pdfIndexer) Index(_ context.Context, page models.ScannedPage) error {
	if page.SequenceID == 1 {
		return errors.New("synthetic failure")
	}
	return nil
}

func TestIndexPDFImagesReportsPartialFailure(t *testing.T) {
	idx := &pdfIndexer{}
	seq := 0
	images := []map[int]model.Image{
		{1: {Reader: strings.NewReader("first")}},
		{2: {Reader: iotest.ErrReader(errors.New("read error"))}},
		{3: {Reader: strings.NewReader("third")}},
	}
	n, err := indexPDFImages(t.Context(), idx, images, "scan", &seq)
	require.ErrorContains(t, err, "2 embedded images failed")
	require.Equal(t, 1, n)
	require.Equal(t, []string{"scan_1"}, idx.released)

	idx.duplicate = true
	n, err = indexPDFImages(t.Context(), idx, []map[int]model.Image{{1: {Reader: strings.NewReader("duplicate")}}}, "scan", &seq)
	require.NoError(t, err)
	require.Zero(t, n)
	_, err = indexPDFImages(t.Context(), idx, []map[int]model.Image{{}}, "scan", &seq)
	require.ErrorContains(t, err, "no embedded images")
}
