import {
  Body,
  Controller,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Roles } from 'src/core/decorators/roles.decorator';
import { UserRole } from 'src/core/enums/commom.enum';
import { JwtGuard } from 'src/core/guards/jwt.guard';
import { RolesGuard } from 'src/core/guards/roles.guard';
import { setRefreshTokenCookie } from 'src/core/utils/cookie.util';
import { extractClientInfo } from './auth-client-info';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { MedicalRegisterDto } from './dto/medical-register.dto';

@ApiTags('Medical Auth')
@Controller('auth/medical')
@UsePipes(
  new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  }),
)
export class MedicalAuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Bác sĩ, nhân viên y tế và quản trị viên đăng nhập',
  })
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const response = await this.authService.login(
      body.identifier,
      body.password,
      extractClientInfo(req),
      'MEDICAL',
    );
    setRefreshTokenCookie(res, response.refreshToken);
    return res.json({ accessToken: response.accessToken, user: response.user });
  }

  @Post('register')
  @UseGuards(JwtGuard, RolesGuard)
  @Roles(UserRole.ADMIN, UserRole.SUPER_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Quản trị viên tạo tài khoản bác sĩ hoặc nhân viên y tế',
  })
  register(@Body() body: MedicalRegisterDto) {
    return this.authService.registerMedical(body);
  }
}
