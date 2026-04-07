package com.aditya.apiservice.repository;

import com.aditya.apiservice.model.AppUser;
import com.aditya.apiservice.model.ScreeningRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ScreeningRequestRepository extends JpaRepository<ScreeningRequest, String> {
    List<ScreeningRequest> findTop10ByUserOrderByCreatedAtDesc(AppUser user);
    Optional<ScreeningRequest> findByIdAndUser(String id, AppUser user);
}
