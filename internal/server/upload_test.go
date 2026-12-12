package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"testing/synctest"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"github.com/denysvitali/odi/pkg/indexer"
)

func TestUploadWorkersStopQueuingAndWaitForCleanup(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		defer cancel()
		var started atomic.Int32
		var finished atomic.Int32
		release := make(chan struct{})
		done := make(chan struct{})
		go func() {
			defer close(done)
			runUploadWorkers(ctx, uploadMaxWorkers+3, func(int) {
				started.Add(1)
				<-release
				finished.Add(1)
			})
		}()

		synctest.Wait()
		require.EqualValues(t, uploadMaxWorkers, started.Load())
		cancel()
		synctest.Wait()
		select {
		case <-done:
			t.Fatal("handler returned before active pages finished")
		default:
		}

		close(release)
		<-done
		require.EqualValues(t, uploadMaxWorkers, started.Load())
		require.EqualValues(t, uploadMaxWorkers, finished.Load())
	})
}

func TestUploadWorkersProcessEachPageOnce(t *testing.T) {
	processed := make([]atomic.Int32, uploadMaxWorkers*3)
	runUploadWorkers(t.Context(), len(processed), func(i int) {
		processed[i].Add(1)
	})
	for i := range processed {
		require.EqualValues(t, 1, processed[i].Load(), "page %d", i)
	}
}

// Exercise multipart validation, independent readers for storage and OCR,
// and digest cleanup on a failed page through the actual HTTP handler.
func TestUploadPageLifecycle(t *testing.T) {
	t.Setenv("ODI_OCR_ALLOW_PRIVATE_TARGETS", "true")
	t.Setenv("ODI_OCR_ALLOWED_HOSTS", "127.0.0.1")
	const scanID = "439a7e01-a4bc-4000-a2a9-00a6939b6a8c"
	const image = "\xff\xd8\xffsynthetic"
	for _, tc := range []struct {
		name       string
		payload    string
		ocrStatus  int
		wantStatus int
		wantPage   string
		releases   int32
	}{
		{"invalid media", "unsupported", 200, 415, "", 0},
		{"success", image, 200, 200, "indexed", 0},
		{"failed OCR", image, 400, 200, "failed", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var releases, submissions atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				switch {
				case r.URL.Path == "/api/v1/ocr":
					submissions.Add(1)
					payload, err := io.ReadAll(r.Body)
					if err != nil || string(payload) != image {
						t.Error("OCR received an incomplete image")
					}
					w.WriteHeader(tc.ocrStatus)
				case r.Method == http.MethodGet && r.URL.Path != "/healthz":
					_, _ = io.WriteString(w, `{"found":true,"_seq_no":1,"_primary_term":1,"_source":{"documentID":"`+scanID+`_1"}}`)
					return
				case r.Method == http.MethodDelete:
					releases.Add(1)
				}
				_, _ = io.WriteString(w, "{}")
			}))
			defer upstream.Close()
			idx, err := indexer.New(upstream.URL, upstream.URL, "")
			require.NoError(t, err)
			storage := newMockRWStorage()
			s := &Server{indexer: idx, storage: storage}
			router := gin.New()
			router.POST("/upload", s.handleUpload)
			var body bytes.Buffer
			form := multipart.NewWriter(&body)
			require.NoError(t, form.WriteField("scanID", scanID))
			file, err := form.CreateFormFile("files", "synthetic.jpg")
			require.NoError(t, err)
			_, err = io.WriteString(file, tc.payload)
			require.NoError(t, err)
			require.NoError(t, form.Close())
			req := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/upload", &body)
			req.Header.Set("Content-Type", form.FormDataContentType())
			res := httptest.NewRecorder()
			router.ServeHTTP(res, req)
			require.Equal(t, tc.wantStatus, res.Code)
			require.Equal(t, tc.releases, releases.Load())
			if tc.wantPage == "" {
				require.Empty(t, storage.pages)
				require.Zero(t, submissions.Load())
				return
			}
			require.EqualValues(t, 1, submissions.Load())
			require.Contains(t, storage.pages, scanID+"_1")
			stored, err := io.ReadAll(storage.pages[scanID+"_1"].Reader)
			require.NoError(t, err)
			require.Equal(t, image, string(stored))
			var result uploadResponse
			require.NoError(t, json.Unmarshal(res.Body.Bytes(), &result))
			require.Len(t, result.Pages, 1)
			require.Equal(t, tc.wantPage, result.Pages[0].Status)
		})
	}
}
