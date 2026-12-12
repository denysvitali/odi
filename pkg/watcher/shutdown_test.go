package watcher

import (
	"context"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestCancellationDropsDebouncedFiles(t *testing.T) {
	dir := t.TempDir()
	w, err := New(Config{Dir: dir, Debounce: time.Hour})
	require.NoError(t, err)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	var called atomic.Bool
	result := make(chan error, 1)
	go func() {
		result <- w.Start(ctx, func(string) error {
			called.Store(true)
			return nil
		})
	}()
	require.Eventually(t, func() bool { return len(w.w.WatchList()) > 0 }, time.Second, time.Millisecond)
	path := filepath.Join(dir, "pending.jpg")
	writeTestFile(t, path, jpegHeader)
	var timer *time.Timer
	require.Eventually(t, func() bool {
		w.mu.Lock()
		defer w.mu.Unlock()
		timer = w.pending[path]
		return timer != nil
	}, time.Second, time.Millisecond)

	cancel()
	select {
	case err := <-result:
		require.ErrorIs(t, err, context.Canceled)
	case <-time.After(time.Second):
		t.Fatal("watcher did not stop on cancellation")
	}
	require.False(t, timer.Stop(), "pending timer should already be stopped")
	require.Empty(t, w.pending)
	require.False(t, called.Load())
	require.FileExists(t, path)
	require.NoError(t, w.Stop())
}

func TestStopDrainsProcessorAndMove(t *testing.T) {
	dir := t.TempDir()
	w, err := New(Config{Dir: dir, Debounce: 30 * time.Millisecond})
	require.NoError(t, err)
	processing := make(chan struct{})
	unblock := make(chan struct{})
	release := sync.OnceFunc(func() { close(unblock) })
	defer release()
	result := make(chan error, 1)
	go func() {
		result <- w.Start(t.Context(), func(string) error {
			close(processing)
			<-unblock
			return nil
		})
	}()
	require.Eventually(t, func() bool { return len(w.w.WatchList()) > 0 }, time.Second, time.Millisecond)
	writeTestFile(t, filepath.Join(dir, "active.jpg"), jpegHeader)
	select {
	case <-processing:
	case <-time.After(time.Second):
		t.Fatal("processor never started")
	}

	stopped := make(chan error, 1)
	go func() { stopped <- w.Stop() }()
	require.Eventually(t, func() bool { return w.w.WatchList() == nil }, time.Second, time.Millisecond)
	select {
	case <-w.stopped:
		t.Fatal("watcher stopped with a processor still active")
	default:
	}
	release()
	select {
	case err := <-stopped:
		require.NoError(t, err)
	case <-time.After(time.Second):
		t.Fatal("Stop did not finish after the active processor returned")
	}
	require.FileExists(t, filepath.Join(w.DoneDir(), "active.jpg"))
	require.ErrorIs(t, <-result, context.Canceled)
}

func TestStopBeforeStart(t *testing.T) {
	w, err := New(Config{Dir: t.TempDir()})
	require.NoError(t, err)
	require.NoError(t, w.Stop())
	require.NoError(t, w.Stop())
	require.Error(t, w.Start(t.Context(), nil))
}
