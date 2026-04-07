package com.aditya.aiworker.dto;

public record ScreeningRequestEvent(
        String requestId,
        String candidateName,
        String resumeText,
        String jobDescription
) {
}
