package com.aditya.apiservice.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.aditya.apiservice.dto.ScreeningHistoryItem;
import com.aditya.apiservice.dto.ScreeningRequestEvent;
import com.aditya.apiservice.dto.ScreeningResponse;
import com.aditya.apiservice.model.AppUser;
import com.aditya.apiservice.model.ScreeningRequest;
import com.aditya.apiservice.model.ScreeningStatus;
import com.aditya.apiservice.repository.ScreeningRequestRepository;
import com.aditya.apiservice.security.AuthenticatedUser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Optional;
import java.time.format.DateTimeFormatter;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.font.PDType1Font;

@Service
@RequiredArgsConstructor
@Slf4j
public class ScreeningService {
    private static final PDType1Font PDF_FONT = new PDType1Font(Standard14Fonts.FontName.HELVETICA);


    private final ScreeningRequestRepository repository;
    private final KafkaTemplate<String, ScreeningRequestEvent> kafkaTemplate;
    private final ResumeAnalysisService resumeAnalysisService;
    private final PdfExtractorService pdfExtractorService;
    private final RedisTemplate<String, Object> redisTemplate;
    private final AuthService authService;
    private final ObjectMapper objectMapper;

    @Value("${kafka.topic.screening-request}")
    private String topic;

    @Value("${app.processing-mode:kafka}")
    private String processingMode;

    public ScreeningResponse submitScreening(
            MultipartFile resumeFile, String jobDescription, String candidateName) throws Exception {

        String resumeText = pdfExtractorService.extractText(resumeFile);

        ScreeningRequest request = new ScreeningRequest();
        request.setFileName(resumeFile.getOriginalFilename());
        request.setCandidateName(candidateName);
        request.setResumeText(resumeText);
        request.setJobDescription(jobDescription);
        request.setUser(getCurrentUser());
        ScreeningRequest saved = repository.save(request);
        saved.setStatus(ScreeningStatus.QUEUED);
        saved = repository.save(saved);

        if ("direct".equalsIgnoreCase(processingMode)) {
            return processDirectly(saved);
        }

        ScreeningRequestEvent event = new ScreeningRequestEvent(
                saved.getId(), candidateName, resumeText, jobDescription
        );

        try {
            kafkaTemplate.send(topic, saved.getId(), event).get();
            log.info("Published screening event for requestId: {}", saved.getId());
        } catch (Exception ex) {
            saved.setStatus(ScreeningStatus.FAILED);
            saved.setResultJson("{\"error\":\"Kafka is unavailable. Screening request was not queued.\"}");
            saved.setCompletedAt(java.time.LocalDateTime.now());
            repository.save(saved);
            throw new IllegalStateException("Kafka is unavailable. Start the broker before submitting screenings.", ex);
        }

        return new ScreeningResponse(
                saved.getId(),
                ScreeningStatus.QUEUED.name(),
                "Resume submitted and queued for Kafka-based processing."
        );
    }

    private ScreeningResponse processDirectly(ScreeningRequest request) {
        try {
            request.setStatus(ScreeningStatus.PROCESSING);
            repository.save(request);

            String result = resumeAnalysisService.analyze(
                    request.getCandidateName(),
                    request.getResumeText(),
                    request.getJobDescription()
            );

            request.setStatus(ScreeningStatus.COMPLETED);
            request.setResultJson(result);
            request.setCompletedAt(java.time.LocalDateTime.now());
            repository.save(request);

            log.info("Completed direct screening for requestId: {}", request.getId());
            return new ScreeningResponse(
                    request.getId(),
                    ScreeningStatus.COMPLETED.name(),
                    "Resume screened successfully using direct AI processing."
            );
        } catch (Exception ex) {
            log.error("Direct screening failed for requestId: {}", request.getId(), ex);
            request.setStatus(ScreeningStatus.FAILED);
            request.setResultJson("{\"error\":\"" + sanitizeErrorMessage(ex.getMessage()) + "\"}");
            request.setCompletedAt(java.time.LocalDateTime.now());
            repository.save(request);
            throw new IllegalStateException("AI screening could not be completed.", ex);
        }
    }

    private String sanitizeErrorMessage(String message) {
        if (message == null || message.isBlank()) {
            return "Processing failed";
        }
        return message.replace("\\\"", "'");
    }

    public Optional<ScreeningRequest> getResult(String requestId) {
        AppUser currentUser = getCurrentUser();
        String cacheKey = "screening:" + requestId;

        try {
            Object cached = redisTemplate.opsForValue().get(cacheKey);
            if (cached instanceof ScreeningRequest request) {
                log.info("Cache hit for requestId: {}", requestId);
                return Optional.of(request);
            }
        } catch (DataAccessException ex) {
            log.warn("Redis unavailable during lookup for requestId {}", requestId);
        }

        Optional<ScreeningRequest> result = repository.findByIdAndUser(requestId, currentUser);
        result.ifPresent(r -> {
            if (r.getStatus() == ScreeningStatus.COMPLETED) {
                try {
                    redisTemplate.opsForValue().set(cacheKey, r, Duration.ofMinutes(30));
                } catch (DataAccessException ex) {
                    log.warn("Redis unavailable during cache write for requestId {}", requestId);
                }
            }
        });

        return result;
    }

    public List<ScreeningHistoryItem> getRecentHistory() {
        return repository.findTop10ByUserOrderByCreatedAtDesc(getCurrentUser())
                .stream()
                .map(request -> new ScreeningHistoryItem(
                        request.getId(),
                        request.getCandidateName(),
                        request.getFileName(),
                        request.getStatus(),
                        request.getCreatedAt(),
                        request.getCompletedAt()
                ))
                .toList();
    }

    public byte[] exportReportPdf(String requestId) {
        ScreeningRequest request = repository.findByIdAndUser(requestId, getCurrentUser())
                .orElseThrow(() -> new IllegalStateException("Screening result not found."));

        if (request.getStatus() != ScreeningStatus.COMPLETED) {
            throw new IllegalStateException("PDF export is available only for completed screenings.");
        }

        try (PDDocument document = new PDDocument();
             ByteArrayOutputStream outputStream = new ByteArrayOutputStream()) {
            List<String> lines = buildPdfLines(request);
            PDPage page = new PDPage(PDRectangle.LETTER);
            document.addPage(page);
            PDPageContentStream content = new PDPageContentStream(document, page);
            float y = 740;

            for (PdfLine line : lines.stream().map(PdfLine::new).toList()) {
                for (String wrappedLine : wrapText(line.renderText(), line.fontSize() == 18 ? 60 : 95)) {
                    if (y < 72) {
                        content.close();
                        page = new PDPage(PDRectangle.LETTER);
                        document.addPage(page);
                        content = new PDPageContentStream(document, page);
                        y = 740;
                    }
                    y = writeLine(content, wrappedLine, line.fontSize(), y);
                }
                y -= line.spacingAfter();
            }

            content.close();

            document.save(outputStream);
            return outputStream.toByteArray();
        } catch (Exception ex) {
            throw new IllegalStateException("Unable to export PDF report.", ex);
        }
    }

    private List<String> buildPdfLines(ScreeningRequest request) {
        List<String> lines = new ArrayList<>();
        Map<String, Object> analysis = parseAnalysis(request.getResultJson());

        lines.add("## Resume Screening Report");
        lines.add("Candidate: " + request.getCandidateName());
        lines.add("Request ID: " + request.getId());
        lines.add("Status: " + request.getStatus());
        lines.add("Created: " + formatDateTime(request.getCreatedAt()));
        lines.add("Completed: " + formatDateTime(request.getCompletedAt()));
        lines.add("");

        if (analysis.isEmpty()) {
            lines.add("Analysis");
            lines.add("No completed AI analysis is available for this request yet.");
            return lines;
        }

        lines.add("Summary");
        lines.add(String.valueOf(analysis.getOrDefault("summary", "No summary available.")));
        lines.add("");
        lines.add("Overall Match");
        lines.add(String.valueOf(analysis.getOrDefault("matchScore", "N/A")) + "/100");
        lines.add("");
        lines.add("Interview Readiness");
        lines.add(String.valueOf(analysis.getOrDefault("interviewReadiness", "N/A")));
        lines.add("ATS Readiness");
        lines.add(String.valueOf(analysis.getOrDefault("atsReadiness", "N/A")));
        lines.add("");

        addListSection(lines, "Matched Skills", analysis.get("matchedSkills"));
        addListSection(lines, "Missing Skills", analysis.get("missingSkills"));
        addListSection(lines, "Strengths", analysis.get("strengths"));
        addListSection(lines, "Concerns", analysis.get("concerns"));
        addFactorSection(lines, analysis.get("factorScores"));
        addListSection(lines, "Recommendations", analysis.get("recommendations"));

        return lines;
    }

    private void addFactorSection(List<String> lines, Object value) {
        lines.add("Factor Scores");
        if (value instanceof Map<?, ?> factorMap && !factorMap.isEmpty()) {
            factorMap.forEach((key, score) -> lines.add("- " + key + ": " + score + "/100"));
        } else {
            lines.add("- No factor scores available.");
        }
        lines.add("");
    }

    private void addListSection(List<String> lines, String title, Object value) {
        lines.add(title);
        List<String> items = toStringList(value);
        if (items.isEmpty()) {
            lines.add("- None");
        } else {
            items.forEach(item -> lines.add("- " + item));
        }
        lines.add("");
    }

    private Map<String, Object> parseAnalysis(String resultJson) {
        if (resultJson == null || resultJson.isBlank()) {
            return Collections.emptyMap();
        }

        try {
            return objectMapper.readValue(resultJson, new TypeReference<>() {});
        } catch (Exception ex) {
            return Map.of("summary", resultJson);
        }
    }

    private List<String> toStringList(Object value) {
        if (!(value instanceof List<?> items)) {
            return List.of();
        }

        return items.stream()
                .map(String::valueOf)
                .filter(item -> !item.isBlank())
                .toList();
    }

    private AppUser getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof AuthenticatedUser principal)) {
            throw new IllegalStateException("No authenticated user found.");
        }
        return authService.getUserByEmail(principal.getEmail());
    }

    private float writeLine(PDPageContentStream content, String text, int fontSize, float y) throws Exception {
        content.beginText();
        content.setFont(PDF_FONT, fontSize);
        content.newLineAtOffset(50, y);
        content.showText(text);
        content.endText();
        return y - (fontSize + 8);
    }

    private List<String> wrapText(String text, int lineLength) {
        return text == null ? List.of("") : java.util.Arrays.stream(text.split("(?<=\\G.{" + lineLength + "})"))
                .toList();
    }

    private String formatDateTime(java.time.LocalDateTime dateTime) {
        return dateTime == null ? "N/A" : dateTime.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
    }

    private record PdfLine(String text) {
        private String renderText() {
            return text.startsWith("## ") ? text.substring(3) : text;
        }

        private int fontSize() {
            return text.startsWith("## ") ? 18 : text.isBlank() ? 10 : isSectionHeading() ? 13 : 11;
        }

        private int spacingAfter() {
            return text.startsWith("## ") ? 8 : text.isBlank() ? 4 : isSectionHeading() ? 2 : 0;
        }

        private boolean isSectionHeading() {
            return !text.startsWith("- ")
                    && !text.startsWith("Candidate:")
                    && !text.startsWith("Request ID:")
                    && !text.startsWith("Status:")
                    && !text.startsWith("Created:")
                    && !text.startsWith("Completed:")
                    && !text.contains("/100")
                    && text.chars().noneMatch(Character::isDigit)
                    && text.length() < 28;
        }
    }
}
