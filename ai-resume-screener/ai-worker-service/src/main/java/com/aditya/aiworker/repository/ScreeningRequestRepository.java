package com.aditya.aiworker.repository;

import com.aditya.aiworker.model.ScreeningRequest;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ScreeningRequestRepository extends JpaRepository<ScreeningRequest, String> {
}
