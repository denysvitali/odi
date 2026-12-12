package ocrclient

import (
	"bytes"
	"context"
	"errors"
	"testing"
	"testing/iotest"
	"testing/synctest"

	"github.com/stretchr/testify/require"
)

func TestProcessWaitsForCapacityBeforeReading(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		c := &Client{sem: make(chan struct{}, 1)}
		require.NoError(t, c.acquire(t.Context()))
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		input := bytes.NewBufferString("synthetic")
		done := make(chan error)
		go func() {
			_, err := c.Process(ctx, input)
			done <- err
		}()

		synctest.Wait()
		require.Equal(t, "synthetic", input.String())
		cancel()
		require.ErrorIs(t, <-done, context.Canceled)
		c.release()

		// Even a free slot must not cause a canceled request to read its input.
		_, err := c.Process(ctx, input)
		require.ErrorIs(t, err, context.Canceled)
		require.Equal(t, "synthetic", input.String())
		require.Empty(t, c.sem)
	})
}

func TestProcessReleasesCapacityOnReadFailure(t *testing.T) {
	c := &Client{sem: make(chan struct{}, 1)}
	failure := errors.New("synthetic read failure")
	_, err := c.Process(t.Context(), iotest.ErrReader(failure))
	require.ErrorIs(t, err, failure)
	require.Empty(t, c.sem)
}
