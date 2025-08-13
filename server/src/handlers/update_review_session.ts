import { db } from '../db';
import { codeReviewSessionsTable } from '../db/schema';
import { type UpdateCodeReviewSessionInput, type CodeReviewSession } from '../schema';
import { eq } from 'drizzle-orm';

export async function updateReviewSession(input: UpdateCodeReviewSessionInput): Promise<CodeReviewSession> {
  try {
    // Build update object with only provided fields
    const updateData: any = {
      updated_at: new Date()
    };

    if (input.status !== undefined) {
      updateData.status = input.status;
    }

    if (input.completed_at !== undefined) {
      updateData.completed_at = input.completed_at;
    }

    if (input.error_message !== undefined) {
      updateData.error_message = input.error_message;
    }

    // Update the review session
    const result = await db.update(codeReviewSessionsTable)
      .set(updateData)
      .where(eq(codeReviewSessionsTable.id, input.id))
      .returning()
      .execute();

    if (result.length === 0) {
      throw new Error(`Code review session with ID ${input.id} not found`);
    }

    return result[0];
  } catch (error) {
    console.error('Review session update failed:', error);
    throw error;
  }
}