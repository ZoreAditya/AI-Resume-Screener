package com.aditya.apiservice.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

@Data
@AllArgsConstructor
public class ScreeningResponse {
    private String requestId;
    private String status;
    private String message;
}
