package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"mime/multipart"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/denysvitali/odi/pkg/contentdigest"
	"github.com/denysvitali/odi/pkg/models"
)

type uploadPageResult struct {
	SequenceID  int    `json:"sequenceID"`
	Status      string `json:"status"`
	DuplicateOf string `json:"duplicateOf,omitempty"`
	Error       string `json:"error,omitempty"`
}

type uploadResponse struct {
	ScanID     string             `json:"scanID"`
	Processed  int                `json:"processed"`
	Duplicates int                `json:"duplicates"`
	Failed     int                `json:"failed"`
	Pages      []uploadPageResult `json:"pages"`
}

const (
	maxUploadSize    = 200 << 20 // 200 MB total
	uploadMaxWorkers = 8         // cap per-upload in-flight file processing
	sniffBufferSize  = 512       // bytes used for MIME sniffing
)

// allowedUploadMimeTypes enumerates the MIME types accepted by the upload
// endpoint. Detected via net/http.DetectContentType. Exposed as a package-level
// var so it can be extended without modifying the handler logic.
var allowedUploadMimeTypes = map[string]struct{}{
	"image/png":       {},
	"image/jpeg":      {},
	"image/webp":      {},
	"image/heic":      {},
	"image/heif":      {},
	"image/tiff":      {},
	"application/pdf": {},
}

// User-facing error strings — kept opaque so internal subsystem names don't
// leak into HTTP responses. The corresponding detail is always logged.
const (
	userErrUploadFailed     = "upload failed"
	userErrDuplicateDoc     = "duplicate document"
	userErrProcessingFailed = "document processing failed"
	userErrUnsupportedMedia = "unsupported media type"
)

// isAllowedMime returns true when the detected MIME type is in the allow-list.
func isAllowedMime(mime string) bool {
	_, ok := allowedUploadMimeTypes[mime]
	return ok
}

func (s *Server) handleUpload(c *gin.Context) {
	if s.indexer == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{
			"error": "upload endpoint not configured: OCR/Indexer not initialized",
		})
		return
	}

	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxUploadSize)

	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid multipart form"})
		return
	}

	defer func() { _ = form.RemoveAll() }()
	files := form.File["files"]
	if len(files) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "no files provided"})
		return
	}

	scanID := c.PostForm("scanID")
	if scanID == "" {
		scanID = uuid.NewString()
	} else if _, err := uuid.Parse(scanID); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid scanID"})
		return
	}
	sequenceIDs, err := parseUploadSequenceIDs(c.PostForm("sequenceIDs"), c.PostForm("sequenceOffset"), len(files))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid page sequence"})
		return
	}
	log.Infof("upload started: scan=%s files=%d", scanID, len(files))
	results := make([]uploadPageResult, len(files))

	// Pre-scan every file so we can reject the whole request with 415 before
	// performing any storage work if even one file is of a disallowed type.
	ctx := c.Request.Context()
	for i, fh := range files {
		if ctx.Err() != nil {
			return
		}
		f, err := fh.Open()
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unable to open uploaded file"})
			log.Errorf("upload scan=%s page=%d: unable to open uploaded file for mime sniff: %v", scanID, sequenceIDs[i], err)
			return
		}
		buf := make([]byte, sniffBufferSize)
		n, err := io.ReadFull(f, buf)
		_ = f.Close()
		if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "unable to read uploaded file"})
			log.Errorf("upload scan=%s page=%d: unable to read uploaded file for mime sniff: %v", scanID, sequenceIDs[i], err)
			return
		}
		mime := http.DetectContentType(buf[:n])
		if idx := bytes.IndexByte([]byte(mime), ';'); idx >= 0 {
			mime = mime[:idx]
		}
		if !isAllowedMime(mime) {
			log.Warnf("upload scan=%s page=%d: rejecting file with disallowed mime %q", scanID, sequenceIDs[i], mime)
			c.JSON(http.StatusUnsupportedMediaType, gin.H{
				"error":    userErrUnsupportedMedia,
				"filename": fh.Filename,
				"detected": mime,
			})
			return
		}
	}

	runUploadWorkers(ctx, len(files), func(i int) {
		results[i] = s.processUploadPage(ctx, files[i], scanID, sequenceIDs[i])
	})
	if ctx.Err() != nil {
		return
	}

	processed := 0
	duplicates := 0
	failed := 0
	for _, r := range results {
		switch r.Status {
		case "indexed":
			processed++
		case "duplicate":
			duplicates++
		default:
			failed++
		}
	}

	log.Infof("upload finished: scan=%s processed=%d duplicates=%d failed=%d", scanID, processed, duplicates, failed)

	// If every page was a duplicate, surface that as a 409 Conflict so clients
	// can distinguish a fully-duplicate batch from a partial-success upload.
	status := http.StatusOK
	if processed == 0 && failed == 0 && duplicates > 0 {
		status = http.StatusConflict
	}

	c.JSON(status, uploadResponse{
		ScanID:     scanID,
		Processed:  processed,
		Duplicates: duplicates,
		Failed:     failed,
		Pages:      results,
	})
}

// runUploadWorkers waits for active pages even on cancellation. The handler
// can then safely release multipart files and read the per-page results.
func runUploadWorkers(ctx context.Context, count int, process func(int)) {
	var wg sync.WaitGroup
	defer wg.Wait()

	sem := make(chan struct{}, uploadMaxWorkers)
	for i := range count {
		select {
		case <-ctx.Done():
			return
		case sem <- struct{}{}:
		}

		wg.Go(func() {
			defer func() { <-sem }()
			// Cancellation can race with admission or worker startup.
			if ctx.Err() == nil {
				process(i)
			}
		})
	}
}

func (s *Server) processUploadPage(ctx context.Context, fh *multipart.FileHeader, scanID string, sequenceID int) uploadPageResult {
	result := uploadPageResult{SequenceID: sequenceID, Status: "failed", Error: userErrUploadFailed}
	f, err := fh.Open()
	if err != nil {
		log.Errorf("upload scan=%s page=%d: unable to open uploaded file", scanID, sequenceID)
		return result
	}
	defer func() { _ = f.Close() }()

	var buf bytes.Buffer
	if _, err := io.Copy(&buf, f); err != nil {
		log.Errorf("upload scan=%s page=%d: unable to read uploaded file", scanID, sequenceID)
		return result
	}
	if ctx.Err() != nil {
		return result
	}

	digest := contentdigest.Sum(buf.Bytes())
	page := models.ScannedPage{
		Reader:        bytes.NewReader(buf.Bytes()),
		ScanID:        scanID,
		SequenceID:    sequenceID,
		ContentDigest: digest,
	}

	reservation, err := s.indexer.ReserveContentDigest(ctx, digest, page.ID())
	if err != nil {
		log.Errorf("upload scan=%s page=%d: dedupe reservation failed", scanID, sequenceID)
		return result
	}
	if !reservation.Reserved {
		result.Status = "duplicate"
		result.DuplicateOf = reservation.ExistingDocumentID
		result.Error = userErrDuplicateDoc
		log.Infof("upload scan=%s page=%d: duplicate of %s", scanID, sequenceID, reservation.ExistingDocumentID)
		return result
	}

	indexed := false
	defer func() {
		if !indexed {
			if err := s.releaseUploadDigest(ctx, digest, page.ID()); err != nil {
				log.Warnf("upload scan=%s page=%d: unable to release content digest", scanID, sequenceID)
			}
		}
	}()

	if ctx.Err() != nil {
		return result
	}
	if err := s.storage.Store(ctx, page); err != nil {
		log.Errorf("upload scan=%s page=%d: storage failure", scanID, sequenceID)
		return result
	}

	page.Reader = bytes.NewReader(buf.Bytes())
	if err := s.indexer.Index(ctx, page); err != nil {
		result.Error = userErrProcessingFailed
		log.Errorf("upload scan=%s page=%d: indexer failure", scanID, sequenceID)
		return result
	}
	indexed = true
	result.Status = "indexed"
	result.Error = ""

	if ctx.Err() != nil {
		return result
	}
	if generated, _, err := s.ensureThumbnailFromReader(ctx, scanID, sequenceID, bytes.NewReader(buf.Bytes())); err != nil {
		if !errors.Is(err, errThumbnailStorageUnsupported) {
			log.Warnf("upload scan=%s page=%d: unable to generate thumbnail", scanID, sequenceID)
		}
	} else if generated {
		log.Debugf("upload scan=%s page=%d: generated thumbnail", scanID, sequenceID)
	}
	return result
}

// Explicit IDs preserve scanner ordering even when concurrent workers complete out of order.
// Older clients can continue sending a contiguous sequenceOffset.
func parseUploadSequenceIDs(rawIDs, rawOffset string, count int) ([]int, error) {
	ids := make([]int, count)
	if rawIDs != "" {
		if err := json.Unmarshal([]byte(rawIDs), &ids); err != nil || len(ids) != count {
			return nil, errors.New("sequenceIDs must match files")
		}
	} else {
		offset := 0
		if rawOffset != "" {
			var err error
			offset, err = strconv.Atoi(rawOffset)
			if err != nil || offset < 0 || offset > math.MaxInt-count {
				return nil, errors.New("invalid sequenceOffset")
			}
		}
		for i := range ids {
			ids[i] = offset + i + 1
		}
	}
	seen := make(map[int]bool, count)
	for _, id := range ids {
		if id <= 0 || seen[id] {
			return nil, errors.New("page IDs must be positive and unique")
		}
		seen[id] = true
	}
	return ids, nil
}

// Cleanup must still run when an upload client disconnects.
func (s *Server) releaseUploadDigest(ctx context.Context, digest, id string) error {
	cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	return s.indexer.ReleaseContentDigest(cleanupCtx, digest, id)
}
