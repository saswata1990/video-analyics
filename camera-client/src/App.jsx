import { useState } from 'react'
import PolygonDrawer from './components/PolygonDrawer'
import Topbar from './components/Topbar'
import { Container } from '@mui/material'
import Dashboard from './components/Dashboard'

function App() {
  const [count, setCount] = useState(0)

  return (
    <>
    <Container maxWidth={false} >
      <Dashboard />
    </Container>
      
    </>
  )
}

export default App
