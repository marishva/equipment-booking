CREATE DATABASE IF NOT EXISTS equipment_booking
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE equipment_booking;

DROP TABLE IF EXISTS requests;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS equipment;

-- Сотрудники: ID 
CREATE TABLE employees (
  id        VARCHAR(20)  NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

-- Оборудование: перечень и кол-во
CREATE TABLE equipment (
  id       VARCHAR(20)  NOT NULL,
  name     VARCHAR(100) NOT NULL,
  quantity INT          NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  CHECK (quantity >= 1)
) ENGINE=InnoDB;

-- Заявки на бронирование
CREATE TABLE requests (
  id           VARCHAR(20) NOT NULL,
  employee_id  VARCHAR(20) NOT NULL,
  equipment_id VARCHAR(20) NOT NULL,
  start_date   DATE        NOT NULL,
  end_date     DATE        NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY (employee_id)  REFERENCES employees(id) ON DELETE CASCADE  ON UPDATE RESTRICT,
  FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  INDEX idx_equipment_dates (equipment_id, start_date, end_date),
  INDEX idx_employee_dates  (employee_id,  start_date, end_date),
  CHECK (end_date >= start_date)
) ENGINE=InnoDB;

-- Начальный парк оборудования
INSERT INTO equipment (id, name, quantity) VALUES
  ('EQ-001', 'Ноутбук Dell XPS 15',      3),
  ('EQ-002', 'MacBook Pro 16"',          2),
  ('EQ-003', 'iPhone 15 Pro (тестовый)', 4),
  ('EQ-004', 'Samsung Galaxy S24',       4),
  ('EQ-005', 'iPad Pro 12.9"',           2),
  ('EQ-006', 'VR-шлем Meta Quest 3',     1),
  ('EQ-007', 'Проектор Epson EB-X51',    1),
  ('EQ-008', 'Осциллограф Rigol DS1054Z',2);

-- Сотрудники
INSERT INTO employees (id, full_name) VALUES
  ('EMP-001', 'Иванов Иван Иванович'),
  ('EMP-002', 'Петрова Анна Сергеевна'),
  ('EMP-003', 'Сидоров Алексей Петрович'),
  ('EMP-004', 'Кузнецова Мария Дмитриевна'),
  ('EMP-005', 'Смирнов Дмитрий Олегович');

-- Заявки: даты относительно CURDATE(), чтобы демо всегда было «живым»
INSERT INTO requests (id, employee_id, equipment_id, start_date, end_date) VALUES
  ('REQ-001', 'EMP-001', 'EQ-001', CURDATE() - INTERVAL 2 DAY,  CURDATE() + INTERVAL 5 DAY),
  ('REQ-002', 'EMP-002', 'EQ-001', CURDATE() - INTERVAL 1 DAY,  CURDATE() + INTERVAL 3 DAY),
  ('REQ-003', 'EMP-003', 'EQ-006', CURDATE() + INTERVAL 1 DAY,  CURDATE() + INTERVAL 6 DAY),
  ('REQ-004', 'EMP-001', 'EQ-002', CURDATE() + INTERVAL 8 DAY,  CURDATE() + INTERVAL 15 DAY),
  ('REQ-005', 'EMP-004', 'EQ-001', CURDATE() + INTERVAL 4 DAY,  CURDATE() + INTERVAL 10 DAY),
  ('REQ-006', 'EMP-005', 'EQ-005', CURDATE() - INTERVAL 10 DAY, CURDATE() - INTERVAL 4 DAY),
  ('REQ-007', 'EMP-002', 'EQ-003', CURDATE(),                   CURDATE() + INTERVAL 2 DAY),
  ('REQ-008', 'EMP-003', 'EQ-007', CURDATE() + INTERVAL 3 DAY,  CURDATE() + INTERVAL 7 DAY),
  ('REQ-009', 'EMP-004', 'EQ-004', CURDATE() + INTERVAL 12 DAY, CURDATE() + INTERVAL 20 DAY),
  ('REQ-010', 'EMP-005', 'EQ-008', CURDATE() - INTERVAL 1 DAY,  CURDATE() + INTERVAL 1 DAY);