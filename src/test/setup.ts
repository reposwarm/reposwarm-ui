import '@testing-library/jest-dom'

// Mock fetch for API tests
global.fetch = vi.fn()

// Reset mocks after each test
afterEach(() => {
  vi.clearAllMocks()
})