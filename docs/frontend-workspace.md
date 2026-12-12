# Document workspace

The home page brings together recent documents, saved searches and upcoming dates. **Upcoming**
shows the first three deadlines found in the next 90 days. Expand the list to see more.
Always check dates against the source document. Automatic extraction can miss deadlines.

## Finding documents

Type a phrase or use AND, OR and NOT in the search field. Press `/` to focus search from any page.
Press `Ctrl+K` or `⌘K` for Quick find, which includes saved searches, recent queries and commands.
Press `?` for keyboard shortcuts.

To start without a keyword, open the filter icon beside the home page search button. For example,
choose **Without** under Barcode and enter a date range, then choose **Show results**. Remove
an individual filter above the results or clear them together. The category shortcuts match
indexed document types and depend on classification being available.

Search terms and filters appear in the URL so Back and Forward restore the search. A bookmarked
URL may contain sensitive terms. **Save search** stores up to twelve named searches in this
browser. You can rename one without changing its filters. Clearing browser storage removes
saved searches, recent queries, local tags, favorites, display preferences and the API token.

## Browsing and organizing

**All documents** lists the most recently indexed pages first. The browser remembers your list
or grid preference. Sorting, local tag filtering and CSV export apply to loaded documents.
Load more pages to include more of the archive. A plus sign after a result count means the
index reported a lower bound. If loading the next page fails, existing results stay visible.
Try again, or refresh the list if the cursor has expired.

Choose **Select** to export a subset or edit tags on several documents together. The tag editor
shows tags common to the selection. Removing one removes it from every selected document.
Tags unique to individual documents stay in place. These local tags are separate from tags
extracted during indexing, which appear in search filters.

Open a document to review its preview, text, dates and barcodes. **Related** searches other scans
for similar content when you open the tab. Browser Back returns to the previous document.
**Copy link** copies a document URL without your search terms. Opening it still requires access
to the archive. **Share** creates a separate time-limited link, optionally protected with a
passphrase and view limit. Manage or revoke links under **Shares**.

## Uploading documents

Choose **Upload** or drop files into the workspace. The browser splits PDFs into page images
and shows a numbered queue. Remove unwanted pages before uploading. Each request carries at
most 25 pages and 199 MiB of page data to leave room for multipart headers.

Duplicate pages link to existing documents. An entirely duplicate batch does not stop later
batches. Choose **Review failed pages** after a partial import to retry only the affected pages.
A canceled transfer may already have indexed some pages. You can retry the queue while the
upload page stays open. Leaving the page clears the queue.

## Verification

Run these commands from `frontend/` after installing dependencies and Playwright Chromium.

```sh
pnpm test
pnpm run lint
pnpm run build
pnpm run test:e2e
```

The browser tests use synthetic API responses on desktop and phone viewports. They exercise
authenticated uploads and previews, navigation, keyboard focus, filters, pagination recovery,
saved searches, related documents, view switching and dark mode.
