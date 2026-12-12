package cli

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/pdfcpu/pdfcpu/pkg/api"
	"github.com/pdfcpu/pdfcpu/pkg/pdfcpu/model"
	"github.com/sirupsen/logrus"
	"github.com/spf13/cobra"

	"github.com/denysvitali/odi/internal/ui"
	"github.com/denysvitali/odi/pkg/contentdigest"
	"github.com/denysvitali/odi/pkg/indexer"
	"github.com/denysvitali/odi/pkg/models"
	"github.com/denysvitali/odi/pkg/reindex"
)

var pdfCmd = &cobra.Command{
	Use:   "pdf [input-folder]",
	Short: "Index PDF documents from a directory",
	Long: `Index PDF documents from a local directory.

This command will:
  1. Walk the specified directory for .pdf files
  2. Extract embedded page images from each PDF using pdfcpu
  3. Process each image through the OCR pipeline
  4. Index the extracted text and metadata in OpenSearch`,
	Args: cobra.ExactArgs(1),
	RunE: runPDF,
}

func init() {
	pdfCmd.Flags().IntP(FlagWorkers, "w", DefaultIndexWorkers, "Number of worker goroutines")

	AddOpenSearchFlags(pdfCmd)
	AddOCRFlags(pdfCmd)
	AddZefixFlags(pdfCmd)
	AddLLMFlags(pdfCmd)
}

func runPDF(cmd *cobra.Command, args []string) error {
	if GetString(cmd, FlagOsAddr) == "" {
		return fmt.Errorf("required flag or env var not set: %s (env: OPENSEARCH_ADDR)", FlagOsAddr)
	}
	if GetString(cmd, FlagOsUsername) == "" {
		return fmt.Errorf("required flag or env var not set: %s (env: OPENSEARCH_USERNAME)", FlagOsUsername)
	}
	if GetString(cmd, FlagOsPassword) == "" {
		return fmt.Errorf("required flag or env var not set: %s (env: OPENSEARCH_PASSWORD)", FlagOsPassword)
	}
	if GetString(cmd, FlagOcrAPIAddr) == "" {
		return fmt.Errorf("required flag or env var not set: %s (env: OCR_API_ADDR)", FlagOcrAPIAddr)
	}

	log := logrus.StandardLogger()
	inputDir := args[0]

	llmClient, err := BuildLLMClient(cmd)
	if err != nil {
		return fmt.Errorf("configure LLM: %w", err)
	}
	opts := commandIndexerOptions(cmd, llmClient)
	opts = append(opts, indexer.WithOcrApiCAPath(GetString(cmd, FlagOcrCaPath)))

	ctx := cmd.Context()
	idx, err := indexer.NewWithContext(
		ctx,
		GetString(cmd, FlagOsAddr),
		GetString(cmd, FlagOcrAPIAddr),
		GetString(cmd, FlagZefixDsn),
		opts...,
	)
	if err != nil {
		ui.PrintErrorf("Failed to create indexer: %v", err)
		return err
	}

	res, err := idx.PingOpensearch(ctx)
	if res != nil && res.Body != nil {
		_ = res.Body.Close()
	}
	if err != nil {
		return fmt.Errorf("ping OpenSearch: %w", err)
	}
	if res.IsError() {
		return fmt.Errorf("OpenSearch ping failed with HTTP %d", res.StatusCode)
	}
	ui.PrintSuccess("Connected to OpenSearch")

	entries, err := os.ReadDir(inputDir)
	if err != nil {
		ui.PrintErrorf("Failed to read directory: %v", err)
		return err
	}

	var pdfFiles []string
	for _, entry := range entries {
		if !entry.IsDir() && strings.EqualFold(filepath.Ext(entry.Name()), ".pdf") {
			pdfFiles = append(pdfFiles, filepath.Join(inputDir, entry.Name()))
		}
	}

	if len(pdfFiles) == 0 {
		ui.PrintWarningf("No PDF files found")
		return nil
	}

	ui.PrintInfof("Found %d PDF file(s)", len(pdfFiles))

	scanID := uuid.NewString()
	seq := 0
	indexed := 0

	failed := 0
	for i, pdfPath := range pdfFiles {
		if err := ctx.Err(); err != nil {
			return err
		}
		n, err := indexPDF(ctx, idx, pdfPath, scanID, &seq)
		indexed += n
		if err != nil {
			log.Errorf("failed to process PDF scan=%s file=%d", scanID, i+1)
			failed++
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if failed > 0 {
		return fmt.Errorf("scan %s: %d of %d PDFs failed or incomplete, %d images indexed", scanID, failed, len(pdfFiles), indexed)
	}

	ui.PrintSuccessf("Indexing complete. %d image(s) indexed from %d PDF(s). Scan ID: %s",
		indexed, len(pdfFiles), scanID)
	return nil
}

// indexPDF extracts embedded images from a PDF and indexes each one.
// It returns the number of images successfully submitted for indexing.
func indexPDF(ctx context.Context, idx reindex.Indexer, pdfPath, scanID string, seq *int) (int, error) {
	f, err := os.Open(pdfPath)
	if err != nil {
		return 0, fmt.Errorf("open PDF: %w", err)
	}
	defer f.Close()

	conf := model.NewDefaultConfiguration()
	conf.ValidationMode = model.ValidationRelaxed

	// ExtractImagesRaw returns one map per page; each map key is the object number.
	pageImages, err := api.ExtractImagesRaw(f, nil, conf)
	if err != nil {
		return 0, fmt.Errorf("extract images from PDF: %w", err)
	}

	return indexPDFImages(ctx, idx, pageImages, scanID, seq)
}

func indexPDFImages(ctx context.Context, idx reindex.Indexer, pageImages []map[int]model.Image, scanID string, seq *int) (int, error) {
	indexed, duplicates, failed := 0, 0, 0
	for _, pageMap := range pageImages {
		for _, img := range pageMap {
			if err := ctx.Err(); err != nil {
				return indexed, err
			}
			data, readErr := io.ReadAll(img.Reader)
			if readErr != nil {
				logrus.Errorf("failed to read image scan=%s object=%d", scanID, img.ObjNr)
				failed++
				continue
			}

			*seq++
			page := models.ScannedPage{
				Reader:        bytes.NewReader(data),
				ScanID:        scanID,
				SequenceID:    *seq,
				ContentDigest: contentdigest.Sum(data),
			}
			reservation, reserveErr := idx.ReserveContentDigest(ctx, page.ContentDigest, page.ID())
			if reserveErr != nil {
				logrus.Errorf("failed to reserve digest scan=%s seq=%d", scanID, *seq)
				failed++
				continue
			}
			if !reservation.Reserved {
				duplicates++
				continue
			}

			indexErr := idx.Index(ctx, page)
			if indexErr != nil {
				cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
				releaseErr := idx.ReleaseContentDigest(cleanupCtx, page.ContentDigest, page.ID())
				cancel()
				if releaseErr != nil {
					logrus.Warnf("failed to release digest scan=%s seq=%d", scanID, *seq)
				}
				logrus.Errorf("failed to index image scan=%s seq=%d", scanID, *seq)
				failed++
				continue
			}
			indexed++
		}
	}

	if err := ctx.Err(); err != nil {
		return indexed, err
	}
	if failed > 0 {
		return indexed, fmt.Errorf("%d embedded images failed", failed)
	}
	if indexed+duplicates == 0 {
		logrus.Warnf("no embedded images found in PDF scan=%s", scanID)
		return 0, fmt.Errorf("no embedded images found")
	}

	return indexed, nil
}
