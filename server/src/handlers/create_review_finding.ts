import { db } from '../db';
import { reviewFindingsTable, codeReviewSessionsTable } from '../db/schema';
import { type CreateReviewFindingInput, type ReviewFinding } from '../schema';
import { eq } from 'drizzle-orm';

export const createReviewFinding = async (input: CreateReviewFindingInput): Promise<ReviewFinding> => {
  try {
    // First validate that the review session exists
    const reviewSession = await db.select()
      .from(codeReviewSessionsTable)
      .where(eq(codeReviewSessionsTable.id, input.review_session_id))
      .execute();

    if (reviewSession.length === 0) {
      throw new Error(`Review session with id ${input.review_session_id} not found`);
    }

    // Insert the review finding record
    const result = await db.insert(reviewFindingsTable)
      .values({
        review_session_id: input.review_session_id,
        type: input.type,
        severity: input.severity,
        title: input.title,
        description: input.description,
        file_path: input.file_path,
        line_number: input.line_number,
        suggestion: input.suggestion,
        ai_confidence: input.ai_confidence.toString(), // Convert number to string for numeric column
        gitlab_comment_id: null // Will be set later when GitLab comment is posted
      })
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const finding = result[0];
    return {
      ...finding,
      ai_confidence: parseFloat(finding.ai_confidence) // Convert string back to number
    };
  } catch (error) {
    console.error('Review finding creation failed:', error);
    throw error;
  }
};