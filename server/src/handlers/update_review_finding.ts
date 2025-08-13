import { db } from '../db';
import { reviewFindingsTable } from '../db/schema';
import { type UpdateReviewFindingInput, type ReviewFinding } from '../schema';
import { eq } from 'drizzle-orm';

export const updateReviewFinding = async (input: UpdateReviewFindingInput): Promise<ReviewFinding> => {
  try {
    // First, verify the finding exists
    const existingFindings = await db.select()
      .from(reviewFindingsTable)
      .where(eq(reviewFindingsTable.id, input.id))
      .execute();

    if (existingFindings.length === 0) {
      throw new Error(`Review finding with ID ${input.id} not found`);
    }

    // Update the finding
    const result = await db.update(reviewFindingsTable)
      .set({
        gitlab_comment_id: input.gitlab_comment_id,
        updated_at: new Date()
      })
      .where(eq(reviewFindingsTable.id, input.id))
      .returning()
      .execute();

    // Convert numeric fields back to numbers before returning
    const updatedFinding = result[0];
    return {
      ...updatedFinding,
      ai_confidence: parseFloat(updatedFinding.ai_confidence) // Convert numeric field
    };
  } catch (error) {
    console.error('Review finding update failed:', error);
    throw error;
  }
};