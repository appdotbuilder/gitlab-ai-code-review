import { db } from '../db';
import { documentationEntriesTable, codeReviewSessionsTable } from '../db/schema';
import { type CreateDocumentationEntryInput, type DocumentationEntry } from '../schema';
import { eq } from 'drizzle-orm';

export const createDocumentationEntry = async (input: CreateDocumentationEntryInput): Promise<DocumentationEntry> => {
  try {
    // Validate that the review session exists
    const reviewSession = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.id, input.review_session_id))
      .execute();

    if (reviewSession.length === 0) {
      throw new Error(`Review session with ID ${input.review_session_id} not found`);
    }

    // Insert documentation entry record
    const result = await db.insert(documentationEntriesTable)
      .values({
        review_session_id: input.review_session_id,
        content: input.content,
        doc_type: input.doc_type,
        file_path: input.file_path
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Documentation entry creation failed:', error);
    throw error;
  }
};