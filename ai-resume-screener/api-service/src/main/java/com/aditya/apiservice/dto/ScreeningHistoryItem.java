package com.aditya.apiservice.dto;

import com.aditya.apiservice.model.ScreeningStatus;
import lombok.AllArgsConstructor;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@AllArgsConstructor
public class ScreeningHistoryItem {
    private String id;
    private String candidateName;
    private String fileName;
    private ScreeningStatus status;
    private LocalDateTime createdAt;
    private LocalDateTime completedAt;
}
