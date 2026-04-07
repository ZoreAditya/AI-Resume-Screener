package com.aditya.apiservice.controller;

import com.aditya.apiservice.dto.AiStatusResponse;
import com.aditya.apiservice.dto.ScreeningHistoryItem;
import com.aditya.apiservice.dto.ScreeningResponse;
import com.aditya.apiservice.model.ScreeningRequest;
import com.aditya.apiservice.service.ScreeningService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.NotBlank;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.Map;
import java.util.Optional;
import java.util.List;

@RestController
@RequestMapping("/api/screening")
@RequiredArgsConstructor
@Tag(name = "Resume Screening", description = "AI-powered resume screening API")
public class ScreeningController {

    private final ScreeningService screeningService;

    @Value("${gemini.api-key:}")
    private String geminiApiKey;

    @Value("${gemini.model:gemini-2.5-flash}")
    private String geminiModel;

    @PostMapping(value = "/submit", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Submit a resume PDF with a job description for AI screening")
    public ResponseEntity<ScreeningResponse> submit(
            @RequestParam("resume") MultipartFile resume,
            @RequestParam("jobDescription") @NotBlank String jobDescription,
            @RequestParam("candidateName") @NotBlank String candidateName) throws Exception {

        ScreeningResponse response = screeningService.submitScreening(resume, jobDescription, candidateName);
        return ResponseEntity.accepted().body(response);
    }

    @GetMapping("/result/{requestId}")
    @Operation(summary = "Get the AI screening result by requestId")
    public ResponseEntity<?> getResult(@PathVariable String requestId) {
        Optional<ScreeningRequest> result = screeningService.getResult(requestId);
        return result.map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/status")
    @Operation(summary = "Check whether real AI analysis is configured")
    public ResponseEntity<AiStatusResponse> getStatus() {
        boolean configured = geminiApiKey != null && !geminiApiKey.isBlank();
        String message = configured
                ? "Gemini AI is configured and the worker is ready for live resume analysis."
                : "Gemini AI key is missing. Set GOOGLE_API_KEY or GEMINI_API_KEY before starting the worker service.";

        return ResponseEntity.ok(new AiStatusResponse(
                configured,
                "Gemini",
                geminiModel,
                message
        ));
    }

    @GetMapping("/history")
    @Operation(summary = "Get recent resume screening requests")
    public ResponseEntity<List<ScreeningHistoryItem>> getHistory() {
        return ResponseEntity.ok(screeningService.getRecentHistory());
    }

    @GetMapping("/export/{requestId}")
    @Operation(summary = "Export a screening result as PDF")
    public ResponseEntity<byte[]> exportPdf(@PathVariable String requestId) {
        byte[] pdf = screeningService.exportReportPdf(requestId);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=screening-report-" + requestId + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<Map<String, String>> handleIllegalState(IllegalStateException ex) {
        return ResponseEntity.status(503).body(Map.of("message", ex.getMessage()));
    }
}
