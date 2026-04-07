package com.aditya.aiworker.service;

import com.aditya.aiworker.dto.ScreeningRequestEvent;
import com.aditya.aiworker.model.ScreeningRequest;
import com.aditya.aiworker.model.ScreeningStatus;
import com.aditya.aiworker.repository.ScreeningRequestRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
@Slf4j
public class ScreeningWorkerService {

    private final ScreeningRequestRepository repository;
    private final ResumeAnalysisService resumeAnalysisService;

    @KafkaListener(topics = "${kafka.topic.screening-request}", groupId = "${spring.kafka.consumer.group-id}")
    public void process(ScreeningRequestEvent event) {
        ScreeningRequest request = repository.findById(event.requestId())
                .orElseThrow(() -> new IllegalStateException("Screening request not found for event " + event.requestId()));

        if (request.getStatus() == ScreeningStatus.COMPLETED) {
            log.info("Skipping already completed screening request {}", request.getId());
            return;
        }

        try {
            request.setStatus(ScreeningStatus.PROCESSING);
            repository.save(request);

            String result = resumeAnalysisService.analyze(
                    event.candidateName(),
                    event.resumeText(),
                    event.jobDescription()
            );

            request.setStatus(ScreeningStatus.COMPLETED);
            request.setResultJson(result);
            request.setCompletedAt(LocalDateTime.now());
            repository.save(request);
        } catch (Exception ex) {
            log.error("Failed to process screening request {}", request.getId(), ex);
            request.setStatus(ScreeningStatus.FAILED);
            request.setResultJson("{\"error\":\"" + sanitizeErrorMessage(ex.getMessage()) + "\"}");
            request.setCompletedAt(LocalDateTime.now());
            repository.save(request);
        }
    }

    private String sanitizeErrorMessage(String message) {
        if (message == null || message.isBlank()) {
            return "Processing failed";
        }
        return message.replace("\"", "'");
    }
}
