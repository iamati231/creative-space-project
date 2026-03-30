package de.creativespace.backend.settings;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

interface AppSettingRepository extends JpaRepository<AppSetting, String> {
    List<AppSetting> findByCategory(String category);
}
