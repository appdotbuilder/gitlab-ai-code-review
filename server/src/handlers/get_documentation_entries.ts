import { db } from '../db';
import { documentationEntriesTable } from '../db/schema';
import { type DocumentationEntry } from '../schema';
import { eq, asc } from 'drizzle-orm';

export const getDocumentationEntries = async (sessionId: number): Promise<DocumentationEntry[]> => {
  try {
    // Query documentation entries for the given session ID
    // Order by doc_type (enum definition order) and creation date for consistent results
    const results = await db.select()
      .from(documentationEntriesTable)
      .where(eq(documentationEntriesTable.review_session_id, sessionId))
      .orderBy(
        asc(documentationEntriesTable.doc_type),
        asc(documentationEntriesTable.created_at)
      )
      .execute();

    // Return the results - no numeric conversions needed for this table
    return results;
  } catch (error) {
    console.error('Failed to get documentation entries:', error);
    throw error;
  }
};