package b2

import (
	"bytes"
	"context"
	"errors"
	"io"
	"testing"

	"github.com/rclone/rclone/fs"
	"github.com/stretchr/testify/require"

	odicrypt "github.com/denysvitali/odi/pkg/crypt"
	"github.com/denysvitali/odi/pkg/models"
)

// Simulate a timeout after the client sent all bytes, before it received a response.
type timeoutPutFS struct {
	fs.Fs
	attempts [][]byte
}

func (f *timeoutPutFS) Put(_ context.Context, in io.Reader, _ fs.ObjectInfo, _ ...fs.OpenOption) (fs.Object, error) {
	data, err := io.ReadAll(in)
	if err != nil {
		return nil, err
	}
	f.attempts = append(f.attempts, data)
	if len(f.attempts) == 1 {
		return nil, errors.New("timeout awaiting response")
	}
	return nil, nil
}

func TestStoreReplaysFullPayloadOnRetry(t *testing.T) {
	for _, tc := range []struct {
		name      string
		thumbnail bool
		encrypted bool
	}{
		{name: "page"},
		{name: "encrypted page", encrypted: true},
		{name: "thumbnail", thumbnail: true},
		{name: "encrypted thumbnail", thumbnail: true, encrypted: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &timeoutPutFS{}
			b := &B2{b2FS: store, bucketName: "synthetic"}
			if tc.encrypted {
				crypt, err := odicrypt.New("synthetic test only")
				require.NoError(t, err)
				b.crypt = crypt
			}

			data := []byte("synthetic document")
			if tc.thumbnail {
				require.NoError(t, b.StoreThumbnail(t.Context(), "scan", 1, bytes.NewBuffer(data)))
			} else {
				require.NoError(t, b.Store(t.Context(), models.ScannedPage{
					ScanID: "scan", SequenceID: 1, Reader: bytes.NewReader(data),
				}))
			}

			require.Len(t, store.attempts, 2)
			got := store.attempts[1]
			require.Equal(t, store.attempts[0], got)
			if tc.encrypted {
				require.NotEqual(t, data, got)
				plain, err := b.crypt.Decrypt(io.NopCloser(bytes.NewReader(got)))
				require.NoError(t, err)
				got, err = io.ReadAll(plain)
				require.NoError(t, err)
			}
			require.Equal(t, data, got)
		})
	}
}
