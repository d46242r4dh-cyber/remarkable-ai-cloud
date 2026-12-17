// SYNTHETIC test data only. No real tablet responses are stored in this project.
// Field names follow community documentation of the USB web interface listing
// and are UNVERIFIED on the tested firmware (including the documented "VissibleName" spelling).

/** A unique marker used to prove that document names never reach diagnostic output. */
export const SENTINEL_NAME = 'SYNTHETIC-PRIVATE-NOTEBOOK-NAME-7f3a';

/**
 * An identifier-like but UNRECOGNIZED field name, standing in for a firmware that
 * used a notebook name as a field name. It must never appear in any output.
 */
export const SENTINEL_FIELD = 'Synthetic_Private_Notebook_Field_7f3a';

/** A unique marker for raw internal error text that must never be printed. */
export const SENTINEL_ERROR_TEXT = 'SYNTHETIC-RAW-ERROR-TEXT-7f3a';

/** The synthetic listing plus one unrecognized identifier-like field. */
export function syntheticListingWithUnknownField(): Record<string, unknown>[] {
  const data = syntheticListing();
  data[1]![SENTINEL_FIELD] = SENTINEL_NAME;
  return data;
}

export function syntheticListing(): Record<string, unknown>[] {
  return [
    {
      ID: '00000000-0000-4000-8000-000000000001',
      Type: 'CollectionType',
      VissibleName: 'Synthetic Folder',
      Parent: '',
      ModifiedClient: '2026-01-01T00:00:00.000Z',
      Bookmarked: false,
    },
    {
      ID: '00000000-0000-4000-8000-000000000002',
      Type: 'DocumentType',
      VissibleName: SENTINEL_NAME,
      Parent: '',
      fileType: 'notebook',
      pageCount: 3,
      sizeInBytes: '12345',
      ModifiedClient: '2026-01-02T00:00:00.000Z',
      Bookmarked: false,
      CurrentPage: 0,
    },
    {
      ID: '00000000-0000-4000-8000-000000000003',
      Type: 'DocumentType',
      VissibleName: 'Synthetic PDF',
      Parent: '',
      fileType: 'pdf',
      pageCount: 1,
      sizeInBytes: '2048',
      ModifiedClient: '2026-01-03T00:00:00.000Z',
      Bookmarked: true,
      CurrentPage: 0,
    },
  ];
}
